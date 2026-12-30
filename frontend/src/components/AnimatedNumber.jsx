import { useEffect, useRef } from "react";
import { animate, useInView } from "framer-motion";

/**
 * Counts up to `value` when it scrolls into view, and animates smoothly from the
 * previous value whenever `value` changes (e.g. after a dashboard refresh).
 */
function AnimatedNumber({ value = 0, suffix = "", duration = 1.2 }) {
  const ref = useRef(null);
  const from = useRef(0);
  const inView = useInView(ref, { once: true, amount: 0.5 });

  useEffect(() => {
    const node = ref.current;
    if (!node || !inView) return undefined;

    const controls = animate(from.current, value, {
      duration,
      ease: "easeOut",
      onUpdate: (latest) => {
        node.textContent = `${Math.round(latest).toLocaleString()}${suffix}`;
      },
    });
    from.current = value;
    return () => controls.stop();
  }, [value, suffix, duration, inView]);

  return (
    <span ref={ref} className="tabular-nums">
      0{suffix}
    </span>
  );
}

export default AnimatedNumber;
