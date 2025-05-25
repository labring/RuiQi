import React, { useEffect, useRef, useMemo, useState } from "react"
import { useAttackEvents } from "@/feature/log/hook/useAttackEvents"
import { AttackEventAggregateResult } from "@/types/log"
import { format } from "date-fns"
import { Badge } from "@/components/ui/badge"
import { AlertTriangle, History, Maximize } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Globe3DMap, type WAFAttackTrajectory, WAF_ATTACK_TRAJECTORY_COLORS, WAF_DEFENSE_CENTER_COORDS } from "@/feature/security-dashboard/component/globe3D-map"

// 数据容器组件 - 负责数据获取和状态管理
const SecurityDashboard = () => {
    const [currentTime, setCurrentTime] = useState(new Date())
    const pollingTimerRef = useRef<number | null>(null)
    const timeUpdateRef = useRef<number | null>(null)

    // 使用useMemo稳定查询参数，避免无限查询
    const queryParams = useMemo(() => ({
        pageSize: 100,
        startTime: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        endTime: new Date().toISOString()
    }), [])

    // 获取24小时攻击事件数据
    const { data: attackEvents, isLoading, error, refetch } = useAttackEvents(queryParams)

    // 设置5秒轮询
    useEffect(() => {
        // 清除现有的轮询
        if (pollingTimerRef.current !== null) {
            clearInterval(pollingTimerRef.current)
            pollingTimerRef.current = null
        }

        // 设置新的轮询 - 5秒间隔
        pollingTimerRef.current = window.setInterval(() => {
            refetch()
        }, 5000)

        // 组件卸载时清除轮询
        return () => {
            if (pollingTimerRef.current !== null) {
                clearInterval(pollingTimerRef.current)
            }
        }
    }, [refetch])

    // 设置时间更新器 - 每秒更新一次时间显示
    useEffect(() => {
        timeUpdateRef.current = window.setInterval(() => {
            setCurrentTime(new Date())
        }, 1000)

        return () => {
            if (timeUpdateRef.current !== null) {
                clearInterval(timeUpdateRef.current)
            }
        }
    }, [])

    // 将WAF攻击事件转换为3D可视化轨道数据
    const wafAttackTrajectoryData: WAFAttackTrajectory[] = React.useMemo(() => {
        if (!attackEvents?.results) return []

        return attackEvents.results
            .filter(event => event.srcIpInfo?.location) // 只显示有位置信息的攻击
            .map((event, index) => ({
                type: "waf_attack",
                order: index + 1,
                from: `${event.srcIp} (${event.srcIpInfo.location.latitude.toFixed(2)}, ${event.srcIpInfo.location.longitude.toFixed(2)})`,
                to: "WAF防护中心",
                flightCode: event.domain,
                date: event.firstAttackTime, // 使用首次攻击时间
                status: event.isOngoing, // 正在进行的攻击和已结束的攻击
                startLat: event.srcIpInfo.location.latitude,
                startLng: event.srcIpInfo.location.longitude,
                endLat: WAF_DEFENSE_CENTER_COORDS.lat,
                endLng: WAF_DEFENSE_CENTER_COORDS.lng,
                // 根据攻击次数调整轨道高度，攻击次数越多轨道越高
                arcAlt: Math.min(0.3, Math.max(0.05, event.count / 500)),
                // 随机分配攻击类型颜色索引
                colorIndex: Math.floor(Math.random() * WAF_ATTACK_TRAJECTORY_COLORS.length)
            }))
    }, [attackEvents])

    // 获取地理位置显示文本
    const getLocationText = (event: AttackEventAggregateResult): string => {
        const { srcIpInfo } = event
        if (!srcIpInfo) return "未知位置"
        
        // 优先显示城市-省份，如果没有城市则显示省份-国家
        if (srcIpInfo.city?.nameZh && srcIpInfo.subdivision?.nameZh) {
            return `${srcIpInfo.subdivision.nameZh}-${srcIpInfo.city.nameZh}`
        } else if (srcIpInfo.subdivision?.nameZh) {
            return `${srcIpInfo.subdivision.nameZh}`
        } else {
            return srcIpInfo.country?.nameZh || "未知位置"
        }
    }

    // 加载状态
    if (isLoading && !attackEvents) {
        return (
            <div className="w-full h-full flex items-center justify-center bg-white">
                <div className="text-center text-gray-900">
                    <div className="text-lg">加载攻击数据中...</div>
                </div>
            </div>
        )
    }

    // 错误状态
    if (error && !attackEvents) {
        return (
            <div className="w-full h-full flex items-center justify-center bg-white">
                <div className="text-center text-red-600">
                    <div className="text-lg">加载攻击数据失败</div>
                    <div className="text-sm mt-2">{error.message}</div>
                </div>
            </div>
        )
    }

    return (
        <div className="relative w-full h-full bg-white overflow-hidden">
            {/* 3D地球背景 */}
            <div className="absolute inset-0 z-0">
                <Globe3DMap wafAttackTrajectoryData={wafAttackTrajectoryData || []} />
            </div>

            {/* 顶部标题栏 */}
            <div className="absolute top-0 left-0 right-0 z-20 p-6">
                <div className="flex items-center justify-between">
                    <h1 className="text-2xl font-bold text-gray-900">雷池 WAF 安全防护监控大屏</h1>
                    <div className="flex items-center gap-4 text-gray-900">
                        <span className="text-lg font-mono">
                            {format(currentTime, "yyyy-MM-dd")}
                        </span>
                        <span className="text-2xl font-mono font-bold">
                            {format(currentTime, "HH:mm:ss")}
                        </span>
                        <Button variant="ghost" size="sm" className="text-gray-900 hover:bg-gray-100">
                            全屏
                        </Button>
                    </div>
                </div>
            </div>

            {/* 左侧统计面板 */}
            <div className="absolute left-0 top-20 bottom-32 w-64 z-10 p-4">
                <div className="h-full space-y-4">
                    {/* 统计卡片区域 */}
                    <div className="space-y-3">
                        {/* 独立访客卡片 */}
                        <div className="bg-white/90 backdrop-blur-sm rounded-lg border border-blue-200 shadow-lg p-4">
                            <div className="flex items-center gap-3">
                                <div className="w-12 h-12 bg-blue-500 rounded-lg flex items-center justify-center">
                                    <svg className="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 20 20">
                                        <path fillRule="evenodd" d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z" clipRule="evenodd" />
                                    </svg>
                                </div>
                                <div className="flex-1">
                                    <p className="text-blue-600 text-sm">近 24 小时独立访客</p>
                                    <p className="text-gray-900 text-2xl font-bold">
                                        {attackEvents?.results?.length || 0}
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* 访问次数卡片 */}
                        <div className="bg-white/90 backdrop-blur-sm rounded-lg border border-cyan-200 shadow-lg p-4">
                            <div className="flex items-center gap-3">
                                <div className="w-12 h-12 bg-cyan-500 rounded-lg flex items-center justify-center">
                                    <svg className="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 20 20">
                                        <path d="M3 4a1 1 0 011-1h12a1 1 0 011 1v2a1 1 0 01-1 1H4a1 1 0 01-1-1V4zM3 10a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H4a1 1 0 01-1-1v-6zM14 9a1 1 0 00-1 1v6a1 1 0 001 1h2a1 1 0 001-1v-6a1 1 0 00-1-1h-2z" />
                                    </svg>
                                </div>
                                <div className="flex-1">
                                    <p className="text-cyan-600 text-sm">近 24 小时访问次数</p>
                                    <p className="text-gray-900 text-2xl font-bold">
                                        {attackEvents?.totalCount || 0}
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* 拦截次数卡片 */}
                        <div className="bg-white/90 backdrop-blur-sm rounded-lg border border-orange-200 shadow-lg p-4">
                            <div className="flex items-center gap-3">
                                <div className="w-12 h-12 bg-orange-500 rounded-lg flex items-center justify-center">
                                    <svg className="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 20 20">
                                        <path fillRule="evenodd" d="M13.477 14.89A6 6 0 015.11 6.524l8.367 8.368zm1.414-1.414L6.524 5.11a6 6 0 018.367 8.367zM18 10a8 8 0 11-16 0 8 8 0 0116 0z" clipRule="evenodd" />
                                    </svg>
                                </div>
                                <div className="flex-1">
                                    <p className="text-orange-600 text-sm">近 24 小时拦截次数</p>
                                    <p className="text-gray-900 text-2xl font-bold">
                                        {attackEvents?.results?.reduce((sum, event) => sum + event.count, 0) || 0}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* 攻击IP区域 */}
                    <div className="flex-1 bg-white/90 backdrop-blur-sm rounded-lg border border-purple-200 shadow-lg p-4">
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="text-gray-900 text-lg font-semibold">攻击 IP</h3>
                            <span className="text-purple-600 text-sm">近 24 小时</span>
                        </div>
                        <div className="space-y-2 h-[calc(100%-60px)] overflow-y-auto">
                            {attackEvents?.results?.slice(0, 10).map((event, index) => {
                                const colors = ['#ef4444', '#f97316', '#eab308', '#84cc16', '#22c55e']
                                const color = colors[index % colors.length]
                                return (
                                    <div key={`${event.srcIp}-${index}`} className="flex items-center justify-between py-2">
                                        <div className="flex items-center gap-2">
                                            <div 
                                                className="w-2 h-2 rounded-full"
                                                style={{ backgroundColor: color }}
                                            ></div>
                                            <span 
                                                className="font-mono text-sm"
                                                style={{ color: color }}
                                            >
                                                {event.srcIp}
                                            </span>
                                        </div>
                                        <span 
                                            className="text-sm font-bold"
                                            style={{ color: color }}
                                        >
                                            {event.count}
                                        </span>
                                    </div>
                                )
                            })}
                        </div>
                    </div>
                </div>
            </div>

            {/* 右侧实时Web攻击事件列表面板 */}
            <div className="absolute right-0 top-20 bottom-32 w-80 z-10 p-4">
                <div className="h-full bg-white/90 backdrop-blur-sm border border-red-200 shadow-lg rounded-lg">
                    {/* 标题栏 */}
                    <div className="p-4 border-b border-red-200">
                        <div className="flex items-center justify-between">
                            <h2 className="text-xl font-bold text-gray-900">实时 Web 攻击</h2>
                            <Button variant="ghost" size="sm" className="text-red-600 hover:text-red-700 hover:bg-red-50">
                                <Maximize className="h-4 w-4" />
                            </Button>
                        </div>
                    </div>

                    {/* 攻击事件列表 */}
                    <div className="p-4 h-[calc(100%-80px)] overflow-y-auto">
                        {attackEvents?.results && attackEvents.results.length > 0 ? (
                            <div className="space-y-3">
                                {attackEvents.results
                                    .filter(event => event.srcIpInfo?.location) // 只显示有位置信息的攻击
                                    .slice(0, 20) // 限制显示数量
                                    .map((event, index) => {
                                        const colorIndex = Math.floor(Math.random() * WAF_ATTACK_TRAJECTORY_COLORS.length)
                                        const trajectoryColor = WAF_ATTACK_TRAJECTORY_COLORS[colorIndex]
                                        return (
                                        <div
                                            key={`${event.srcIp}-${event.domain}-${index}`}
                                            className="flex items-center justify-between p-3 rounded-lg bg-gray-50 border border-red-100 hover:bg-gray-100 transition-all duration-200"
                                        >
                                            <div className="flex-1 min-w-0">
                                                {/* IP地址 */}
                                                <div className="flex items-center gap-2">
                                                    <div 
                                                        className="w-2 h-2 rounded-full animate-pulse" 
                                                        style={{ backgroundColor: trajectoryColor }}
                                                    ></div>
                                                    <span 
                                                        className="font-mono text-sm font-semibold"
                                                        style={{ color: trajectoryColor }}
                                                    >
                                                        {event.srcIp}
                                                    </span>
                                                </div>
                                                
                                                {/* 地理位置 */}
                                                <div className="mt-1 text-red-600 text-sm">
                                                    {getLocationText(event)}
                                                </div>
                                                
                                                {/* 攻击时间 */}
                                                <div className="mt-1 text-gray-500 text-xs font-mono">
                                                    {format(new Date(event.firstAttackTime), "yyyy-MM-dd HH:mm:ss")}
                                                </div>
                                            </div>

                                            <div className="flex flex-col items-end gap-1">
                                                {/* 攻击次数 */}
                                                <Badge 
                                                    variant={event.count >= 10 ? "destructive" : event.count >= 5 ? "secondary" : "outline"}
                                                    className="text-xs font-mono"
                                                >
                                                    {event.count} 次
                                                </Badge>
                                                
                                                {/* 攻击状态 */}
                                                {event.isOngoing ? (
                                                    <Badge variant="destructive" className="text-xs animate-pulse">
                                                        <AlertTriangle className="h-3 w-3 mr-1" />
                                                        进行中
                                                    </Badge>
                                                ) : (
                                                    <Badge variant="outline" className="text-xs text-gray-500">
                                                        <History className="h-3 w-3 mr-1" />
                                                        已结束
                                                    </Badge>
                                                )}
                                            </div>
                                        </div>
                                    )})}
                            </div>
                        ) : (
                            <div className="text-center text-gray-500 mt-8">
                                <AlertTriangle className="h-12 w-12 mx-auto mb-2 opacity-50" />
                                <div className="text-lg">暂无攻击数据</div>
                                <div className="text-sm mt-1">等待实时攻击事件...</div>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* 底部QPS图表区域 (预留空间) */}
            <div className="absolute bottom-0 left-0 right-0 h-32 z-10 p-4">
                <div className="h-full bg-white/90 backdrop-blur-sm border border-purple-200 shadow-lg rounded-lg flex items-center justify-center">
                    <div className="text-center text-gray-500">
                        <h3 className="text-lg font-semibold text-gray-900 mb-2">实时 QPS</h3>
                        <p className="text-sm">QPS图表区域 (待开发)</p>
                    </div>
                </div>
            </div>

            {/* 右上角状态指示器 */}
            <div className="absolute top-6 right-6 z-20">
                <div className="flex items-center gap-2 px-3 py-2 bg-white/90 backdrop-blur-sm rounded-lg border border-green-200 shadow-lg">
                    <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></div>
                    <span className="text-green-600 text-sm font-medium">实时监控中</span>
                </div>
            </div>
        </div>
    )
}

export default SecurityDashboard