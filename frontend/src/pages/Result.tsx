
import { useState } from "react";
import "./Result.css";

import catBody from "../assets/cat-body.webp";
import catTail from "../assets/cat-siri.webp";
import butterflyLeft from "../assets/left.webp";
import butterflyRight from "../assets/right.webp";
import curtainImage from "../assets/curtain.webp";
import { saveRanking, type RankingSaveResult } from "../utils/rankingStorage";
import { publicAsset } from "../utils/publicAsset";

const curtainDurationMs = 850;

type Props = {
  answer: number;
  actual: number;
  nickname: string;
  demo?: boolean;
  onRanking: (result: RankingSaveResult) => void;
};

export default function ResultScreen({
  answer,
  actual,
  nickname,
  demo = false,
  onRanking,
}: Props) {
  const [curtainClosing, setCurtainClosing] = useState(false);

  // 予想回数と実際の接触回数の差
  const difference = Math.abs(answer - actual);

  const largerCount = Math.max(answer, actual);
  const score = largerCount === 0 ? 100 : Math.round((100 * Math.min(answer, actual)) / largerCount);

  // ランキングボタンを押したとき
  const handleRankingClick = () => {
    if (curtainClosing) return;

    // 名前・予想のスコア・回答値・接触回数を保存
    const result = saveRanking(nickname, score, answer, actual, demo);

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onRanking(result);
      return;
    }

    setCurtainClosing(true);

    // 幕が降りたらランキング画面に移動
    setTimeout(() => {
      onRanking(result);
    }, curtainDurationMs);
  };

  // 予想のスコアによって称号を決定
  let title: string;
  let titleIcon: string;

  if (score >= 90) {
    title = "ひげマスター！";
    titleIcon = "👑";
  } else if (score >= 70) {
    title = "ひげじょうず！";
    titleIcon = "🌟";
  } else if (score >= 50) {
    title = "ひげみならい！";
    titleIcon = "🐱";
  } else {
    title = "もういっかいやってみよう！";
    titleIcon = "🐾";
  }

  // 既存の称号を、ネコカンくんが話す自然な語尾にする
  const catMessage =
    score < 50
      ? "もういっかいやってみようニャ！"
      : `${title.replace(/[！!]+$/, "")}だニャ！`;

  return (
    <div className="result-page">

      {/* 左右の蝶々 */}
      <img
        src={butterflyLeft}
        className="butterfly butterfly-left"
        alt=""
      />

      <img
        src={butterflyRight}
        className="butterfly butterfly-right"
        alt=""
      />

      {/* ネコ */}
      <div className="cat">
        <img
          src={catTail}
          className="cat-tail"
          alt=""
        />

        <img
          src={catBody}
          className="cat-body"
          alt=""
        />
      </div>

      {/* ネコカンくんの猫耳吹き出し。GitHubに追加された透過画像を使用 */}
      <div className="result-cat-speech" role="status" aria-label={`ネコカンくん：${catMessage}`}>
        <img src={publicAsset('nekokan-hukidasi.webp')} alt="" draggable={false} />
        <span className="result-cat-speech-text" aria-hidden="true">{catMessage}</span>
      </div>

      {/* タイトル */}
      <h1 className="result-heading">
        <span className="party-icon">🎉</span>
        <span>けっかはっぴょう</span>
        <span className="party-icon">🎉</span>
      </h1>

      {/* 予想のスコアと称号 */}
      <div className="result-card">

        <p className="whisker-text">
          🐱 よそうのせいかくさ
        </p>

        <div className="match-rate">
          {score}
          <span>%</span>
        </div>

        <div className="result-area">
          <span className="title-icon">{titleIcon}</span>
          <span className="result-title">{title}</span>
        </div>

      </div>

      {/* 回答結果 */}
      <div className="answer-card">

        <div className="answer-row">

          <div className="answer-item answer-user">
            <span>🐾 きみのこたえ</span>
            <strong>{answer}こ</strong>
          </div>

          <div className="answer-item answer-actual">
            <span>🐾 ほんとうは</span>
            <strong>{actual}こ</strong>
          </div>

        </div>

        <p className="difference">
          {difference === 0
            ? "🐱 ぴったり！🐱"
            : `✨ ${difference}こちがい！ ✨`}
        </p>

      </div>

      {/* ランキングボタン */}
      <div className="result-buttons">
        <button
          className="ranking-button"
          onClick={handleRankingClick}
          disabled={curtainClosing}
        >
          🏆 ランキングをみる
        </button>
      </div>

      {/* 赤い幕 */}
      <img
        src={curtainImage}
        style={{ animationDuration: curtainDurationMs + "ms" }}
        className={`stage-curtain ${
          curtainClosing ? "curtain-drop" : ""
        }`}
        alt=""
      />

    </div>
  );
}
