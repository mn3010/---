
import { useState, useEffect, useRef } from 'react'
import WindTransitionCanvas from './components/WindTransitionCanvas'
import { getSensorStatus, resetSensorCount, startSensorSession, type PlayerCount } from './utils/sensorApi'
import { publicAsset } from './utils/publicAsset'
import type { RankingSaveResult } from './utils/rankingStorage'
import StartScreen from './components/StartScreen'
import AnswerScreen  from './components/AnswerScreen'
import NameScreen from './components/NameScreen'
import Result from './pages/Result'
import Ranking from './pages/Ranking'
import AdminExport from './pages/AdminExport'
import resultBackground from './assets/result-background-new.png.png'
import resultCatBody from './assets/cat-body.png.png'
import resultCatTail from './assets/cat-siri.png'
import resultButterflyLeft from './assets/left.png'
import resultButterflyRight from './assets/right.png'
import resultCurtain from './assets/curtain.png'
import rankingCat from './assets/Ranking-cat.png'
import rankingBackground from './assets/Ranking-background.png'
import './App.css'
import './components/StartScreen.css'
import './styles/WindTransition.css'
import './components/AnswerScreen.css'
import './styles/Responsive.css'
import './styles/PageTurnTransition.css'

type Screen = 'start' | 'answer' | 'name' | 'result' | 'ranking'

// 名前入力への遷移が終わった後に、後続画面の素材だけを先読みする。
const preloadImages = [
  publicAsset('sipponasi.png'), publicAsset('nekokan-tail.png'),
  publicAsset('nekokan-nyuryoku-no-cat.png'), publicAsset('nekokan-back.png'),
  resultBackground, resultCatBody, resultCatTail,
  resultButterflyLeft, resultButterflyRight, publicAsset('nekokan-hukidasi.png'),
  resultCurtain, rankingBackground, rankingCat,
]

export default function App() {
  const params = new URLSearchParams(window.location.search)
  const demo = params.get('demo') === '1'
  const [actual, setActual] = useState(0)
  const [sensorBusy, setSensorBusy] = useState(false)
  const [sensorError, setSensorError] = useState('')
  const sensorLock = useRef(false)
  const [screen, setScreen] = useState<Screen>('start')
  const [answer, setAnswer] = useState<number | null>(null)
  const [playerName, setPlayerName] = useState('')
  const [rankingResult, setRankingResult] = useState<RankingSaveResult | null>(null)
  const [isWindPlaying, setIsWindPlaying] = useState(false)
  const [isPageTurning, setIsPageTurning] = useState(false)
  const pageTurnTimers = useRef<ReturnType<typeof setTimeout>[]>([])
  const windTimers = useRef<ReturnType<typeof setTimeout>[]>([])

  // ホーム画面と葉っぱの遷移中は先読みしない。
  // 同じURLは一度だけ読み込み、失敗しても次の素材へ進む。
  const imageCache = useRef<Map<string, HTMLImageElement>>(new Map())

  useEffect(() => {
    if (screen === 'start' || isWindPlaying) return
    let cancelled = false

    async function preloadAllScreens() {
      for (const src of new Set(preloadImages)) {
        if (cancelled) return
        if (imageCache.current.has(src)) continue

        const img = new Image()
        img.decoding = 'async'
        imageCache.current.set(src, img)

        try {
          await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve()
            img.onerror = () => reject(new Error('Image preload failed'))
            img.src = src
            if (img.complete && img.naturalWidth > 0) resolve()
          })
          if (!cancelled && typeof img.decode === 'function') {
            await img.decode().catch(() => {})
          }
        } catch {
          imageCache.current.delete(src)
        } finally {
          img.onload = null
          img.onerror = null
        }
      }
    }

    // 名前入力への遷移完了後に開始。読み込み完了まで操作を止めない。
    const timer = window.setTimeout(() => { void preloadAllScreens() }, 150)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [screen, isWindPlaying])

  useEffect(() => {
    return () => {
      windTimers.current.forEach(clearTimeout)
      pageTurnTimers.current.forEach(clearTimeout)
    }
  }, [])

  async function startGame(players: PlayerCount) {
    if (sensorLock.current || isWindPlaying) return

    sensorLock.current = true
    setSensorBusy(true)
    setSensorError('')
    try {
      if (!demo) await startSensorSession(players)
    } catch (error) {
      console.warn('Sensor session start failed:', error)
      setSensorError('計測を準備できません。係の人に知らせて、もう一度押してください。')
      return
    } finally {
      sensorLock.current = false
      setSensorBusy(false)
    }

    setActual(0)
    setAnswer(null)
    setPlayerName('')
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setScreen('name')
      return
    }

    setIsWindPlaying(true)
    // 密度が最大になるタイミングで背後の画面を切り替える
    windTimers.current.push(setTimeout(() => {
      setScreen('name')
    }, 2760))

    // 葉っぱが飛び去ったら演出を終了
    windTimers.current.push(setTimeout(() => {
      setIsWindPlaying(false)
      windTimers.current = []
    }, 3900))
  }

  // 名前画面の猫が後ろを向き、名前入力のシートを下へ引っぱる。
  // 下にある回答画面の猫は演出終了まで表示しない。
  function confirmNameWithPageTurn() {
    if (isPageTurning || !playerName.trim()) return

    setAnswer(null)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setScreen('answer')
      return
    }

    setIsPageTurning(true)
    pageTurnTimers.current.push(setTimeout(() => {
      setScreen('answer')
      setIsPageTurning(false)
      pageTurnTimers.current = []
    }, 2800))
  }

  function cancelTransitions() {
    windTimers.current.forEach(clearTimeout)
    pageTurnTimers.current.forEach(clearTimeout)
    windTimers.current = []
    pageTurnTimers.current = []
    setIsWindPlaying(false)
    setIsPageTurning(false)
  }

  function returnToStart() {
    cancelTransitions()
    setSensorError('')
    setAnswer(null)
    setPlayerName('')
    setScreen('start')
  }

  async function confirmAnswer() {
    if (answer === null || sensorLock.current || isPageTurning || screen !== 'answer') return
    sensorLock.current = true
    setSensorBusy(true)
    setSensorError('')
    try {
      if (demo) {
        // 回答を確定するたびに、3〜12回の仮の接触回数を使う。
        setActual(3 + Math.floor(Math.random() * 10))
      } else {
        const status = await getSensorStatus()
        if (!status.connected || !status.recording) throw new Error('Sensor not ready')
        setActual(status.count)
      }
      setScreen('result')
    } catch (error) {
      console.warn('Sensor read failed:', error)
      setSensorError('計測結果を取得できません。係の人に計測終了・送信を確認してもらい、もう一度けっていを押してください。')
    } finally {
      sensorLock.current = false
      setSensorBusy(false)
    }
  }

  // 次の体験はリセット成功後に開始する。失敗時はランキング画面で再試行。
  async function finishGameAndReturnToStart() {
    if (sensorLock.current) return
    sensorLock.current = true
    setSensorBusy(true)
    setSensorError('')
    try {
      if (!demo) {
        const status = await resetSensorCount()
        if (status.count !== 0 || !status.recording) throw new Error('Reset not confirmed')
      }
      setActual(0)
      setRankingResult(null)
      returnToStart()
    } catch (error) {
      console.warn('Sensor reset failed:', error)
      setSensorError('リセットできません。係の人に知らせて、もう一度ネコカン君を押してください。')
    } finally {
      sensorLock.current = false
      setSensorBusy(false)
    }
  }

  if (params.get('admin') === '1') {
    return <AdminExport />
  }

  if (screen === 'result' && answer !== null) {
    return (
      
        <Result
          answer={answer}
          actual={actual}
          nickname={playerName}
          demo={demo}
          onRanking={(result) => {
            setRankingResult(result)
            setScreen('ranking')
          }}
        />
      
    )
  }

  if (screen === 'ranking') {
    return (
      
        <Ranking
          currentEntry={rankingResult?.entry}
          onBack={() => { void finishGameAndReturnToStart() }}
          busy={sensorBusy}
          error={sensorError || (rankingResult?.saved === false
            ? 'ランキングを保存できませんでした。今回の結果はこの画面で確認できます。'
            : '')}
          demo={demo}
        />
      
    )
  }

  return (
    
    <main className="nekohan" lang="ja">
      <div className="page">
        {screen === 'start' && (
          <StartScreen
            onStart={players => { void startGame(players) }}
            busy={sensorBusy}
            transitioning={isWindPlaying}
            error={sensorError}
          />
        )}

        {(screen === 'answer' || (screen === 'name' && isPageTurning)) && (
          <div className={isPageTurning ? 'page-turn-answer-underlay' : 'page-turn-answer-normal'}>
          <AnswerScreen
            answer={answer}
            onChange={(value) => { if (!sensorLock.current) setAnswer(value) }}
            onConfirm={() => { void confirmAnswer() }}
            onBack={() => { if (!sensorLock.current) { cancelTransitions(); setSensorError(''); setScreen('name') } }}
            busy={sensorBusy}
            error={sensorError}
            showCat={!isPageTurning}
          />
          </div>
        )}

        {screen === 'name' && (
          <NameScreen
            name={playerName}
            onChange={setPlayerName}
            onBack={returnToStart}
            onConfirm={confirmNameWithPageTurn}
            isPageTurning={isPageTurning}
          />
        )}
        {isPageTurning && (
          <img
            src={publicAsset('nekokan-back.png')}
            className="name-pull-cat"
            alt=""
            aria-hidden="true"
            draggable={false}
          />
        )}
      </div>

      {isPageTurning && <div className="page-turn-input-blocker" aria-hidden="true" />}

      {isWindPlaying && <WindTransitionCanvas />}

    </main>
    
  )
}
