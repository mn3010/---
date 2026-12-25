import type { PlayerCount } from '../utils/sensorApi'
import { publicAsset } from '../utils/publicAsset'

type Props = {
  onStart: (players: PlayerCount) => void
  busy: boolean
  transitioning: boolean
  error: string
}

export default function StartScreen({ onStart, busy, transitioning, error }: Props) {
  return (
    <section className="start-artwork" aria-label="ネコカン スタート画面">
      <h1 className="visually-hidden">ネコカン</h1>

      {/* 本体・黒目・しっぽを別レイヤーにして動かす */}
      <div className="start-cat" role="img" aria-label="ネコカン君">
        <img src={publicAsset('nekokan-tail.webp')} className="start-cat-tail" alt="" draggable={false} aria-hidden="true" />
        <img
          src={publicAsset('sipponasi.webp')}
          className="start-nekokankun"
          alt=""
          draggable={false}
        />
        <span className="start-cat-pupil start-cat-pupil-left" aria-hidden="true" />
        <span className="start-cat-pupil start-cat-pupil-right" aria-hidden="true" />
        <span className="start-cat-eyelid start-cat-eyelid-left" aria-hidden="true" />
        <span className="start-cat-eyelid start-cat-eyelid-right" aria-hidden="true" />
      </div>

      <div className="start-modes" role="group" aria-label="人数をえらぶ">
        <button type="button" disabled={busy || transitioning} onClick={() => onStart(1)}>
          ひとりであそぶ
        </button>
        <button type="button" disabled={busy || transitioning} onClick={() => onStart(2)}>
          ふたりであそぶ
        </button>
      </div>
      {(busy || error) && (
        <p className="start-feedback" role={error ? 'alert' : 'status'}>
          {error || '計測を準備しています…'}
        </p>
      )}
    </section>
  )
}
