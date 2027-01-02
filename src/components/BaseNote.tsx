/** 底圖載不到時的提醒。封路線畫在自己的圖層，不受影響 */
export const BaseNote = ({ retry }: { retry: () => void }) => <p className="base-note" role="status">底圖暫時無法載入，封路位置仍可查看。<button type="button" onClick={retry}>重試</button></p>;
