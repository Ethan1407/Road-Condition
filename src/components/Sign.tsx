import { SIGN, type Ride } from "../lib/ride.ts";
/** 和地圖上相同的路牌，用在清單和圖例。旁邊一定有文字，所以對螢幕閱讀器隱藏 */
export const Sign = ({ ride, hollow = false, size = 20 }: { ride: Ride; hollow?: boolean; size?: number }) => (
  <svg className="sign" data-ride={ride} data-hollow={hollow || undefined} width={size} height={Math.round((size * 38) / 34)} viewBox="-17 -32.5 34 36" aria-hidden="true" focusable="false"><path className="s-body" d={SIGN.whole} /><path className="s-mark" d={SIGN.symbol[ride]} /></svg>
);
