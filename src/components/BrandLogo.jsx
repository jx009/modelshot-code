import { brandRects } from "../lib/brand-mark.js";
import styles from "./BrandLogo.module.css";

// Geometry follows the supplied 176 × 160 mark, without the presentation card's padding.
export function BrandMark({ size = 32 }) {
  return <svg className={styles.mark} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 176 160" width={size} height={size * 160 / 176} fill="currentColor" aria-hidden="true" focusable="false">
    {brandRects.map(rect => <rect key={rect.width} {...rect} />)}
  </svg>;
}

export default function BrandLogo() {
  return <><BrandMark /><span className={styles.wordmark}>来塔绘梦<small>letaidraw</small></span></>;
}
