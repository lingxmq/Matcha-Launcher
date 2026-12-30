import { reduceMotion } from '../motion';

/** 数字变了就顶一下：变大从下面上来，变小从上面落下 */
export function bump(node: HTMLElement, value: number | null | undefined) {
  let last = value;
  return {
    update(next: number | null | undefined) {
      if (next !== last && next != null && last != null && !reduceMotion())
        node.animate([{ transform: `translateY(${next > last ? 7 : -7}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 280, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
      last = next;
    },
  };
}

/** 加星标：星星弹一下，周围散开六颗小点 */
export function burst(node: HTMLElement) {
  if (reduceMotion()) return;
  node.animate([{ scale: '1' }, { scale: '.6', offset: 0.2 }, { scale: '1.35', offset: 0.55 }, { scale: '1' }], { duration: 420, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  const { left, top, width, height } = node.getBoundingClientRect();
  for (let i = 0; i < 6; i++) {
    const dot = document.createElement('i');
    Object.assign(dot.style, { position: 'fixed', left: `${left + width / 2 - 2}px`, top: `${top + height / 2 - 2}px`, width: '4px', height: '4px', borderRadius: '50%', background: 'var(--md-primary)', zIndex: '60', pointerEvents: 'none' } satisfies Partial<CSSStyleDeclaration>);
    document.body.appendChild(dot);
    const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
    dot.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${Math.cos(a) * 20}px, ${Math.sin(a) * 20}px) scale(.3)`, opacity: 0 }],
      { duration: 460, delay: 90, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'both' }).onfinish = () => dot.remove();
  }
}
