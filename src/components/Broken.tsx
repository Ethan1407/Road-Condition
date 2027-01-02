"use client";
/** 程式出錯時的畫面。整頁重新載入最可靠，也能換掉壞掉的舊檔案 */
export const Broken = () => <div className="page" role="alert"><h1>這個頁面出了問題</h1><p>畫面沒有成功載入，所以現在看不到封路，不代表沒有封路。</p><p><button type="button" className="button" onClick={() => location.reload()}>重新載入</button></p><p>還是不行的話，請直接查<a href="https://168.thb.gov.tw/" target="_blank" rel="noopener noreferrer">公路局路況</a>和當地主管機關的公告。</p></div>;
