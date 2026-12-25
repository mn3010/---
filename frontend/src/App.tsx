
import { useState, useEffect, useRef, type CSSProperties } from 'react'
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
import resultBackground from './assets/result-background-new.webp'
import resultCatBody from './assets/cat-body.webp'
import resultCatTail from './assets/cat-siri.webp'
import resultButterflyLeft from './assets/left.webp'
import resultButterflyRight from './assets/right.webp'
import resultCurtain from './assets/curtain.webp'
import rankingCat from './assets/Ranking-cat.webp'
import rankingBackground from './assets/Ranking-background.webp'
import './App.css'
import './components/StartScreen.css'
import './styles/WindTransition.css'
import './components/AnswerScreen.css'
import './styles/Responsive.css'
import './styles/PageTurnTransition.css'

type Screen = 'start' | 'answer' | 'name' | 'result' | 'ranking'

const windDurationMs = 2500
const pageTurnDurationMs = 1800

// 先読みする素材は次の画面に限定し、画像のキャッシュ管理はブラウザに任せる。
const nextImages: Record<Screen, string[]> = {
  start: [publicAsset('nekokan-nickname.webp')],
  name: [publicAsset('nekokan-nyuryoku-no-cat.webp'), publicAsset('nekokan-back.webp')],
  answer: [
    resultBackground, resultCatBody, resultCatTail, resultCurtain,
    resultButterflyLeft, resultButterflyRight, publicAsset('nekokan-hukidasi.webp'),
  ],
  result: [rankingBackground, rankingCat],
  ranking: [],
}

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

  useEffect(() => {
    if (screen === 'start' && !isWindPlaying) return
    if (screen === 'name' && isWindPlaying) return
    for (const src of nextImages[screen]) {
      const image = new Image()
      image.fetchPriority = 'low'
      image.decoding = 'async'
      image.src = src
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
    }, windDurationMs * 0.71))

    // 葉っぱが飛び去ったら演出を終了
    windTimers.current.push(setTimeout(() => {
      setIsWindPlaying(false)
      windTimers.current = []
    }, windDurationMs))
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
    }, pageTurnDurationMs))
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
      <div className="page" style={{ '--page-turn-duration': pageTurnDurationMs + 'ms' } as CSSProperties}>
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
            src={publicAsset('nekokan-back.webp')}
            className="name-pull-cat"
            alt=""
            aria-hidden="true"
            draggable={false}
          />
        )}
      </div>

      {isPageTurning && <div className="page-turn-input-blocker" aria-hidden="true" />}

      {isWindPlaying && <WindTransitionCanvas durationMs={windDurationMs} />}

    </main>
    
  )
}
