import React, { useEffect, useRef, useMemo } from "react"
import { WebGLRenderer, PerspectiveCamera, Scene, AmbientLight, DirectionalLight, Color, MeshStandardMaterial, FrontSide, PointLight } from "three"
import { OrbitControls } from "three/addons/controls/OrbitControls.js"
import ThreeGlobe from "three-globe"
import countries from "./files/globe-data-min.json"
import type { FeatureCollection, GeoJsonProperties, Geometry } from "./geojson"
import { useAttackEvents } from "@/feature/log/hook/useAttackEvents"

// 攻击轨道数据类型 - 保持与航班数据相同的结构
type AttackTrajectory = {
    type: string
    order: number
    from: string
    to: string
    flightCode: string
    date: string
    status: boolean
    startLat: number
    startLng: number
    endLat: number
    endLng: number
    arcAlt: number
    colorIndex: number // 随机颜色索引
}

// 轨道颜色数组 - 保持原有颜色并添加更多
const TRAJECTORY_COLORS = [
    "#8ed4ff", // 原有颜色1 - 浅蓝色
    "#a071da", // 原有颜色2 - 紫色
    "#ff6b6b", // 红色 - 高危攻击
    "#4ecdc4", // 青色 - 中等攻击
    "#45b7d1", // 蓝色 - 一般攻击
    "#96ceb4", // 绿色 - 低级攻击
    "#ffeaa7", // 黄色 - 扫描类攻击
    "#fd79a8"  // 粉色 - 特殊攻击
]

// 杭州坐标 (目标地址)
const HANGZHOU_COORDS = {
    lat: 30.274084,
    lng: 120.155070
}

// 全局WebGL上下文管理 - 避免StrictMode重复创建问题
const globalGlobeInstance: {
    renderer: WebGLRenderer | null
    camera: PerspectiveCamera | null
    scene: Scene | null
    globe: ThreeGlobe | null
    controls: OrbitControls | null
    animationId: number | null
    isInitialized: boolean
    isCreating: boolean  // 防止并发创建
    elementRef: HTMLDivElement | null
    componentCount: number  // 追踪使用该实例的组件数量
    resizeHandler: (() => void) | null // 存储resize处理函数
} = {
    renderer: null,
    camera: null,
    scene: null,
    globe: null,
    controls: null,
    animationId: null,
    isInitialized: false,
    isCreating: false,
    elementRef: null,
    componentCount: 0,
    resizeHandler: null
}

// Globe组件 - 使用全局WebGL上下文管理
const Globe = React.memo(({ trajectoryData }: { trajectoryData: AttackTrajectory[] }) => {
    const globeRef = useRef<HTMLDivElement>(null)
    const isMountedRef = useRef(false)

    // 初始化或重用全局Three.js实例
    useEffect(() => {
        if (!globeRef.current) return

        const el = globeRef.current
        isMountedRef.current = true
        globalGlobeInstance.componentCount++

        console.log(`Globe component mounted, count: ${globalGlobeInstance.componentCount}`)

        // 如果正在创建中，等待创建完成
        if (globalGlobeInstance.isCreating) {
            console.log('WebGL context is being created, waiting...')
            const checkInterval = setInterval(() => {
                if (!globalGlobeInstance.isCreating && globalGlobeInstance.isInitialized) {
                    clearInterval(checkInterval)
                    attachToElement(el)
                }
            }, 50)
            return () => clearInterval(checkInterval)
        }

        // 如果全局实例已存在且有效，重用它
        if (globalGlobeInstance.isInitialized && globalGlobeInstance.renderer) {
            console.log('Reusing existing WebGL context...')
            attachToElement(el)
            return
        }

        // 创建新实例
        createGlobeInstance(el)

        // 清理函数
        return () => {
            console.log(`Globe component unmounting, count: ${globalGlobeInstance.componentCount}`)
            isMountedRef.current = false
            globalGlobeInstance.componentCount--

            // 只有当没有组件使用时才清理全局实例
            if (globalGlobeInstance.componentCount <= 0) {
                setTimeout(() => {
                    // 再次检查是否真的没有组件在使用
                    if (globalGlobeInstance.componentCount <= 0) {
                        console.log('No components using global instance, cleaning up...')
                        cleanupGlobalInstance()
                    }
                }, 1000) // 延迟清理，给路由切换一些时间
            }
        }
    }, [])

    // 将现有canvas附加到新元素
    const attachToElement = (el: HTMLDivElement) => {
        if (!globalGlobeInstance.renderer) return

        const rect = el.getBoundingClientRect()

        // 如果canvas不在当前容器中，移动它
        if (!el.contains(globalGlobeInstance.renderer.domElement)) {
            el.innerHTML = ''
            el.appendChild(globalGlobeInstance.renderer.domElement)
            globalGlobeInstance.elementRef = el
        }

        // 设置容器样式
        el.style.setProperty("width", "100%")
        el.style.setProperty("height", "100%")
        el.style.setProperty("overflow", "hidden")

        // 更新尺寸
        if (globalGlobeInstance.camera) {
            globalGlobeInstance.camera.aspect = rect.width / rect.height
            globalGlobeInstance.camera.updateProjectionMatrix()
        }
        globalGlobeInstance.renderer.setSize(rect.width, rect.height)
    }

    // 创建新的Globe实例
    const createGlobeInstance = (el: HTMLDivElement) => {
        if (globalGlobeInstance.isCreating || globalGlobeInstance.isInitialized) {
            return
        }

        console.log('Creating new global WebGL context...')
        globalGlobeInstance.isCreating = true

        const rect = el.getBoundingClientRect()
        el.innerHTML = ''

        try {
            // 创建新的Three.js实例
            const renderer = new WebGLRenderer({
                antialias: true,
                logarithmicDepthBuffer: false,
                alpha: true,
                preserveDrawingBuffer: true  // 保持绘制缓冲区
            })
            const camera = new PerspectiveCamera(50, rect.width / rect.height, 0.001, 1000)
            const scene = new Scene()

            renderer.setPixelRatio(window.devicePixelRatio)
            renderer.setSize(rect.width, rect.height)
            el.appendChild(renderer.domElement)
            el.style.setProperty("width", "100%")
            el.style.setProperty("height", "100%")
            el.style.setProperty("overflow", "hidden")

            const controls = new OrbitControls(camera, renderer.domElement)

            // 设置灯光
            const ambientLight = new AmbientLight(new Color(0xFFFFFF), 1)
            const dLight = new DirectionalLight(new Color(0x000000), 0.6)
            dLight.position.set(-400, 100, 400)
            const dLight1 = new DirectionalLight(new Color(0xFFFFFF), 1)
            dLight1.position.set(-200, 500, 200)
            const dLight2 = new PointLight(new Color(0xFFFFFF), 0.8)
            dLight2.position.set(-200, 500, 200)
            const dirLight = new DirectionalLight(0x000000, 1)
            dirLight.position.set(5, 3, 4)
            scene.add(ambientLight, dLight, dLight1, dLight2, dirLight)

            // 设置相机
            camera.aspect = rect.width / rect.height
            camera.position.z = 400
            camera.position.x = 0
            camera.position.y = 0
            camera.updateProjectionMatrix()

            // 设置控制器
            controls.enableDamping = true
            controls.enablePan = false
            controls.minDistance = 200
            controls.maxDistance = 500
            controls.rotateSpeed = 0.8
            controls.zoomSpeed = 1
            controls.autoRotate = false
            controls.minPolarAngle = Math.PI / 5
            controls.maxPolarAngle = Math.PI - Math.PI / 5

            // 创建地球
            console.log('Creating globe instance...')
            const globe = new ThreeGlobe({ waitForGlobeReady: true, animateIn: true })
            scene.add(globe)

            const globeMaterial = new MeshStandardMaterial({
                color: new Color(0xa071da),
                metalness: 1,
                roughness: 0.75,
                side: FrontSide,
                depthWrite: false  // 保持原有设置
            })

            globe
                .showGlobe(true)
                .globeMaterial(globeMaterial)
                .showAtmosphere(true)
                .atmosphereColor("#a071da")
                .atmosphereAltitude(0.25)

            globe
                .hexPolygonsData(countries.features)
                .hexPolygonResolution(3)
                .hexPolygonAltitude(0.001)
                .hexPolygonMargin(0.4)
                .hexPolygonColor((e) => {
                    const countryCode = (e as FeatureCollection<Geometry, GeoJsonProperties>["features"][number]).properties!.ISO_A3
                    return countryCode === "CHN" ? "rgba(255, 255, 255, 1)" : "rgba(241, 230, 255, 0.87)"
                })

            globe.rotateY(-Math.PI * (5 / 9))
            globe.rotateZ(-Math.PI / 6)

            // 设置 onGlobeReady 回调（只设置一次）
            globe.onGlobeReady(() => {
                console.log('Globe is ready!')
            })

            // 更新全局实例
            globalGlobeInstance.renderer = renderer
            globalGlobeInstance.camera = camera
            globalGlobeInstance.scene = scene
            globalGlobeInstance.globe = globe
            globalGlobeInstance.controls = controls
            globalGlobeInstance.elementRef = el
            globalGlobeInstance.isInitialized = true
            globalGlobeInstance.isCreating = false

            // 动画循环
            const animate = () => {
                if (!globalGlobeInstance.isInitialized || !isMountedRef.current) return

                camera.lookAt(scene.position)
                controls.update()
                renderer.render(scene, camera)
                globalGlobeInstance.animationId = requestAnimationFrame(animate)
            }

            console.log('Starting animation loop...')
            animate()

            // 窗口大小变化处理
            const handleResize = () => {
                if (!globalGlobeInstance.camera || !globalGlobeInstance.renderer) return
                if (!globalGlobeInstance.elementRef) return

                const newRect = globalGlobeInstance.elementRef.getBoundingClientRect()
                globalGlobeInstance.camera.aspect = newRect.width / newRect.height
                globalGlobeInstance.camera.updateProjectionMatrix()
                globalGlobeInstance.renderer.setSize(newRect.width, newRect.height)
            }

            // 保存 resize 处理函数的引用
            globalGlobeInstance.resizeHandler = handleResize
            window.addEventListener('resize', handleResize)

        } catch (error) {
            console.error('Failed to create WebGL context:', error)
            globalGlobeInstance.isCreating = false
        }
    }

    // 清理全局实例
    const cleanupGlobalInstance = () => {
        console.log('Cleaning up global WebGL context...')

        if (globalGlobeInstance.animationId) {
            cancelAnimationFrame(globalGlobeInstance.animationId)
        }

        if (globalGlobeInstance.renderer) {
            globalGlobeInstance.renderer.dispose()
            globalGlobeInstance.renderer.forceContextLoss()
        }

        if (globalGlobeInstance.controls) {
            globalGlobeInstance.controls.dispose()
        }

        if (globalGlobeInstance.scene) {
            globalGlobeInstance.scene.clear()
        }

        // 正确移除事件监听器
        if (globalGlobeInstance.resizeHandler) {
            window.removeEventListener('resize', globalGlobeInstance.resizeHandler)
            globalGlobeInstance.resizeHandler = null
        }

        // 重置全局实例
        globalGlobeInstance.renderer = null
        globalGlobeInstance.camera = null
        globalGlobeInstance.scene = null
        globalGlobeInstance.globe = null
        globalGlobeInstance.controls = null
        globalGlobeInstance.animationId = null
        globalGlobeInstance.isInitialized = false
        globalGlobeInstance.isCreating = false
        globalGlobeInstance.elementRef = null
    }

    // 更新轨迹数据
    useEffect(() => {
        if (!globalGlobeInstance.globe || !globalGlobeInstance.isInitialized || !trajectoryData || trajectoryData.length === 0) {
            return
        }

        console.log('Updating globe data, trajectoryData length:', trajectoryData.length)

        const globe = globalGlobeInstance.globe

        // 生成攻击源点和目标点数据
        const pointsData = Array.from(trajectoryData
            .reduce((p, c) => {
                // 攻击源点
                p.set(`${c.startLat},${c.startLng}`, {
                    lat: c.startLat,
                    lng: c.startLng,
                })
                // 目标点 (杭州)
                p.set(`${c.endLat},${c.endLng}`, {
                    lat: c.endLat,
                    lng: c.endLng,
                })
                return p
            }, new Map<string, { lat: number; lng: number }>()).values()
        )

        // 更新轨迹数据 - 恢复较细的线条
        globe
            .arcsData(trajectoryData)
            .arcColor((e: unknown) => {
                const trajectory = e as AttackTrajectory
                // 使用随机分配的颜色索引
                return TRAJECTORY_COLORS[trajectory.colorIndex]
            })
            .arcAltitude((e: unknown) => (e as AttackTrajectory).arcAlt)
            .arcStroke(0.3) // 恢复较细的线条，从0.8减少到0.4
            .arcDashLength(0.9)
            .arcDashGap(4)
            .arcDashAnimateTime(1000)
            .arcsTransitionDuration(1000)
            .arcDashInitialGap((e: unknown) => (e as AttackTrajectory).order * 1)

        // 使用 ringsData 创建环形动画效果
        globe
            .ringsData(pointsData)
            .pointColor("#ffffaa")
            .pointsMerge(true)
            .pointRadius(0.25)

        console.log('Globe data updated successfully!')
    }, [trajectoryData])

    return <div ref={globeRef}></div>
})

// 数据容器组件 - 负责数据获取和状态管理
const SecurityDashboard = () => {
    // 使用useMemo稳定查询参数，避免无限查询
    const queryParams = useMemo(() => ({
        pageSize: 100,
        startTime: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        endTime: new Date().toISOString()
    }), [])

    // 获取24小时攻击事件数据
    const { data: attackEvents, isLoading, error } = useAttackEvents(queryParams)

    // 将攻击事件转换为轨道数据 - 保持与航班数据相同的格式
    const trajectoryData: AttackTrajectory[] = React.useMemo(() => {
        if (!attackEvents?.results) return []

        return attackEvents.results
            .filter(event => event.srcIpInfo?.location) // 只显示有位置信息的攻击
            .map((event, index) => ({
                type: "attack",
                order: index + 1,
                from: `${event.srcIp} (${event.srcIpInfo.location.latitude.toFixed(2)}, ${event.srcIpInfo.location.longitude.toFixed(2)})`,
                to: "杭州",
                flightCode: event.domain,
                date: event.firstAttackTime, // 使用首次攻击时间
                status: event.isOngoing, // 正在进行的攻击和已结束的攻击
                startLat: event.srcIpInfo.location.latitude,
                startLng: event.srcIpInfo.location.longitude,
                endLat: HANGZHOU_COORDS.lat,
                endLng: HANGZHOU_COORDS.lng,
                // 根据攻击次数调整轨道高度，攻击次数越多轨道越高
                arcAlt: Math.min(0.3, Math.max(0.05, event.count / 500)),
                // 随机分配颜色索引
                colorIndex: Math.floor(Math.random() * TRAJECTORY_COLORS.length)
            }))
    }, [attackEvents])

    // 加载状态
    if (isLoading) {
        return (
            <div className="w-full h-full flex items-center justify-center">
                <div className="text-center">
                    <div className="text-lg">加载攻击数据中...</div>
                </div>
            </div>
        )
    }

    // 错误状态
    if (error) {
        return (
            <div className="w-full h-full flex items-center justify-center">
                <div className="text-center text-red-500">
                    <div className="text-lg">加载攻击数据失败</div>
                    <div className="text-sm mt-2">{error.message}</div>
                </div>
            </div>
        )
    }

    // 确保有数据后再渲染Globe
    if (!trajectoryData || trajectoryData.length === 0) {
        return (
            <div className="w-full h-full flex items-center justify-center">
                <div className="text-center">
                    <div className="text-lg">暂无攻击数据</div>
                </div>
            </div>
        )
    }

    // 数据准备完毕，渲染Globe
    return <Globe trajectoryData={trajectoryData} />
}

export default SecurityDashboard