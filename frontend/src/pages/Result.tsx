
import { useState } from "react";
import "./Result.css";

import catBody from "../assets/cat-body.png.png";
import catTail from "../assets/cat-siri.png";
import butterflyLeft from "../assets/left.png";
import butterflyRight from "../assets/right.png";
import curtainImage from "../assets/curtain.png";
import { saveRanking } from "../utils/rankingStorage";

const WHISKER_COUNT = 8;

type Props = {
  answer: number;
  actual: number;
  nickname: string;
  onRanking: (entryId: string) => void;
};

export default function ResultScreen({
  answer,
  actual,
  nickname,
  onRanking,
}: Props) {
  const [curtainClosing, setCurtainClosing] = useState(false);

  // 予想回数と実際の接触回数の差
  const difference = Math.abs(answer - actual);

  const distanceFromTarget = Math.abs(actual - WHISKER_COUNT);
  const contactRate = Math.round((Math.max(0, WHISKER_COUNT - distanceFromTarget) / WHISKER_COUNT) * 100);

  // ランキングボタンを押したとき
  const handleRankingClick = () => {
    if (curtainClosing) return;

    // 名前・接触スコア・回答値・実測値を保存
    const newEntry = saveRanking(nickname, contactRate, answer, actual);

    setCurtainClosing(true);

    // 幕が降りたらランキング画面に移動
    setTimeout(() => {
      onRanking(newEntry.id);
    }, 1200);
  };

  // 接触スコアによって称号を決定
  let title: string;
  let titleIcon: string;

  if (contactRate >= 90) {
    title = "ひげマスター！";
    titleIcon = "👑";
  } else if (contactRate >= 70) {
    title = "ひげじょうず！";
    titleIcon = "🌟";
  } else if (contactRate >= 50) {
    title = "ひげみならい！";
    titleIcon = "🐱";
  } else {
    title = "もういっかいやってみよう！";
    titleIcon = "🐾";
  }

  // 既存の称号を、ネコカンくんが話す自然な語尾にする
  const catMessage =
    contactRate < 50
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
        <img src="/nekokan-hukidasi.png" alt="" draggable={false} />
        <span className="result-cat-speech-text" aria-hidden="true">{catMessage}</span>
      </div>

      {/* タイトル */}
      <h1 className="result-heading">
        <span className="party-icon">🎉</span>
        <span>けっかはっぴょう</span>
        <span className="party-icon">🎉</span>
      </h1>

      {/* 接触スコアと称号 */}
      <div className="result-card">

        <p className="whisker-text">
          🐱 ひげのはんのう（{WHISKER_COUNT}ほんがきじゅん）
        </p>

        <div className="match-rate">
          {contactRate}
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
        className={`stage-curtain ${
          curtainClosing ? "curtain-drop" : ""
        }`}
        alt=""
      />

    </div>
  );
}
