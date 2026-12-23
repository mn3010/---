import { useState } from "react";
import { downloadRankingCsv, loadRanking } from "../utils/rankingStorage";

export default function AdminExport() {
  const [message, setMessage] = useState("");
  const count = loadRanking().length;

  function exportCsv() {
    try {
      downloadRankingCsv();
      setMessage("CSVのダウンロードを開始しました。保存先を確認してください。");
    } catch (error) {
      console.error(error);
      setMessage("CSV出力に失敗しました。もう一度お試しください。");
    }
  }

  return (
    <main lang="ja" style={{ position: "fixed", inset: 0, zIndex: 10000, overflow: "auto", background: "#fff", color: "#222", padding: "24px", textAlign: "left" }}>
      <section style={{ maxWidth: "600px", margin: "0 auto" }}>
        <h1 style={{ fontSize: "24px" }}>ネコカンくん・データ出力</h1>
        <p>保存済み体験記録：{count}件</p>
        <p>この端末に保存されている記録をCSVで出力します。</p>
        <button type="button" disabled={count === 0} onClick={exportCsv} style={{ padding: "14px 20px", fontSize: "18px", cursor: "pointer" }}>CSVをダウンロード</button>
        <p role="status">{message}</p>
        <p>古い記録に回答回数・実測回数がない場合は空欄になります。</p>
        <a href={window.location.pathname}>スタート画面へ戻る</a>
      </section>
    </main>
  );
}
