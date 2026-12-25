// 全套 QQ / Apple iOS 3D 柔光质感 Emoji 矢量库（72 款完整日常表情 + 手势 + 美食饮品 + 萌宠符号，零外部网络请求，彻底替代 Windows 生硬系统 Emoji）

export interface SocialSticker {
  code: string;
  label: string;
  aliases?: string[];
  /** true = 自动绘制 iOS/QQ 经典 3D 暖金圆球高光底 */
  face?: boolean;
  svg: string;
}

/* 参数化五官小助手，保证 30 款黄脸表情每一颗都拥有 Apple Color Emoji 级的立体柔光与灵动神态 */
const BLUSH = `<ellipse cx="10.4" cy="20.4" rx="3.4" ry="2" fill="#FF7373" opacity="0.58"/><ellipse cx="25.6" cy="20.4" rx="3.4" ry="2" fill="#FF7373" opacity="0.58"/>`;
const EYES_ARC = `<path d="M10.4 15.4c1-1.7 3-1.7 4 0M21.6 15.4c1-1.7 3-1.7 4 0" stroke="#592B0B" stroke-width="2.15" stroke-linecap="round" fill="none"/>`;
const EYES_DOT = `<ellipse cx="13" cy="15.4" rx="1.8" ry="2.3" fill="#4A2208"/><ellipse cx="23" cy="15.4" rx="1.8" ry="2.3" fill="#4A2208"/><circle cx="13.5" cy="14.6" r="0.6" fill="#FFF"/><circle cx="23.5" cy="14.6" r="0.6" fill="#FFF"/>`;
const SWEAT_R = `<path d="M27.6 9.2c1.7 2.2 2.4 4.4 1 5.7-1.1 1-3 .1-3-1.9 0-1.2.8-2.4 2-3.8Z" fill="url(#tearGrad)"/>`;
const SWEAT_L = `<path d="M8.6 9.4c-1.7 2.2-2.4 4.4-1 5.7 1.1 1 3 .1 3-1.9 0-1.2-.8-2.4-2-3.8Z" fill="url(#tearGrad)"/>`;

export const SOCIAL_STICKERS: SocialSticker[] = [
  // ==================== 第 1~3 排：全套 iOS / QQ 经典 3D 黄脸（对齐 QQ emoji 面板顺序） ====================
  {
    code: '[微笑]', label: '微笑', aliases: ['😊', '🙂'], face: true,
    svg: `${BLUSH}${EYES_ARC}<path d="M13.2 22.2c2.2 2.6 7.4 2.6 9.6 0" stroke="#592B0B" stroke-width="2.2" stroke-linecap="round" fill="none"/>`,
  },
  {
    code: '[惬意]', label: '惬意', aliases: ['😌'], face: true,
    svg: `${BLUSH}<path d="M10.2 13.2c1.3-.8 2.9-.8 4.2 0M21.6 13.2c1.3-.8 2.9-.8 4.2 0" stroke="#7A4116" stroke-width="1.6" stroke-linecap="round" fill="none"/><path d="M10.4 16.4c1.2 1.3 3 1.3 4.2 0M21.4 16.4c1.2 1.3 3 1.3 4.2 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/><path d="M13.8 22.6c2.1 2.1 6.3 2.1 8.4 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/>`,
  },
  {
    code: '[亲亲]', label: '亲亲', aliases: ['😗', '😙'], face: true,
    svg: `${BLUSH}${EYES_DOT}<path d="M17.2 21.2c2.1 0 2.5 1.8.8 2.4 1.8.6 1.3 2.5-.8 2.5" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  },
  {
    code: '[冷汗]', label: '冷汗', aliases: ['😓'], face: true,
    svg: `${SWEAT_L}<path d="M10.6 16.6c1.2 1.1 2.8 1.1 4 0M21.4 16.6c1.2 1.1 2.8 1.1 4 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/><path d="M14.2 24.4c2-1.8 5.6-1.8 7.6 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/>`,
  },
  {
    code: '[惊恐汗]', label: '慌张冷汗', aliases: ['😰'], face: true,
    svg: `<path d="M18 3.6a14.4 14.4 0 0 1 14.2 12H3.8A14.4 14.4 0 0 1 18 3.6Z" fill="url(#coldSweatGrad)" opacity="0.62"/>${SWEAT_L}${EYES_DOT}<path d="M13.6 24.6c2-2.4 6.8-2.4 8.8 0Z" fill="#7A1C1C"/>`,
  },
  {
    code: '[吐舌笑]', label: '眯眼吐舌', aliases: ['😝', '😛'], face: true,
    svg: `<path d="M10.2 13.4 14.6 16l-4.4 2.4M25.8 13.4 21.4 16l4.4 2.4" stroke="#592B0B" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M11.6 21h12.8c-.4 3.6-2.9 5.6-6.4 5.6s-6-2-6.4-5.6Z" fill="#7A1C1C"/><path d="M14.8 22.4h6.4v4.1a3.2 3.2 0 0 1-6.4 0Z" fill="#FF6B81"/>`,
  },
  {
    code: '[开心]', label: '露齿开心', aliases: ['😄', '😀'], face: true,
    svg: `${BLUSH}${EYES_ARC}<path d="M11.2 20.4h13.6c-.3 4.6-3 7.2-6.8 7.2s-6.5-2.6-6.8-7.2Z" fill="#7A1C1C"/><path d="M12.1 20.6h11.8" stroke="#FFF" stroke-width="2.2" stroke-linecap="round"/>`,
  },
  {
    code: '[调皮]', label: '眨眼吐舌', aliases: ['😜'], face: true,
    svg: `<path d="M10.2 15.6c1.2-1.5 3-1.5 4.2 0" stroke="#592B0B" stroke-width="2.2" stroke-linecap="round" fill="none"/><circle cx="23" cy="15.2" r="3.2" fill="#FFF"/><circle cx="23" cy="15.2" r="1.6" fill="#3B1D08"/><path d="M12.2 21.2h11.6c-.5 3.4-2.6 5.2-5.8 5.2s-5.3-1.8-5.8-5.2Z" fill="#7A1C1C"/><path d="M15.2 22.4h5.6v4a2.8 2.8 0 0 1-5.6 0Z" fill="#FF6B81"/>`,
  },
  {
    code: '[暖心]', label: '温柔微笑', aliases: ['☺️', '🥰'], face: true,
    svg: `<ellipse cx="10.2" cy="20" rx="3.8" ry="2.2" fill="#FF6565" opacity="0.7"/><ellipse cx="25.8" cy="20" rx="3.8" ry="2.2" fill="#FF6565" opacity="0.7"/>${EYES_ARC}<path d="M14.2 22.3c1.9 1.9 5.7 1.9 7.6 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/>`,
  },
  {
    code: '[色]', label: '爱心眼', aliases: ['😍', '🤩'], face: true,
    svg: `<path d="M12.6 17.6S8.8 15 8.8 12.4c0-1.4 1.1-2.4 2.4-2.4.8 0 1.4.4 1.4 1 0-.6.6-1 1.4-1 1.3 0 2.4 1 2.4 2.4 0 2.6-3.8 5.2-3.8 5.2Z" fill="url(#heartGrad)"/><path d="M23.4 17.6S19.6 15 19.6 12.4c0-1.4 1.1-2.4 2.4-2.4.8 0 1.4.4 1.4 1 0-.6.6-1 1.4-1 1.3 0 2.4 1 2.4 2.4 0 2.6-3.8 5.2-3.8 5.2Z" fill="url(#heartGrad)"/><path d="M12.4 21.4h11.2c-.4 3.8-2.6 5.8-5.6 5.8s-5.2-2-5.6-5.8Z" fill="#7A1C1C"/>`,
  },
  {
    code: '[失落]', label: '失落低头', aliases: ['😔'], face: true,
    svg: `<path d="M10 13.6c1.4.9 3 .8 4.4-.2M26 13.6c-1.4.9-3 .8-4.4-.2" stroke="#7A4116" stroke-width="1.8" stroke-linecap="round" fill="none"/><path d="M10.6 17.4c1.2 1 2.8 1 4 0M21.4 17.4c1.2 1 2.8 1 4 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/><path d="M14.6 24.4c1.9-1.4 4.9-1.4 6.8 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/>`,
  },
  {
    code: '[呲牙]', label: '呲牙大笑', aliases: ['😁'], face: true,
    svg: `${BLUSH}${EYES_ARC}<rect x="10.8" y="20.4" width="14.4" height="5.8" rx="2.9" fill="#FFF" stroke="#592B0B" stroke-width="1.8"/><path d="M11.6 23.3h12.8" stroke="#592B0B" stroke-width="1.2"/>`,
  },
  {
    code: '[坏笑]', label: '得意坏笑', aliases: ['😏'], face: true,
    svg: `<path d="M10.2 13.4c1.4-.9 3.1-.7 4.4.3M21.2 12.6c1.5-.8 3.4-.3 4.6 1" stroke="#592B0B" stroke-width="1.9" stroke-linecap="round" fill="none"/><ellipse cx="13.8" cy="16.2" rx="1.7" ry="1.9" fill="#4A2208"/><ellipse cx="23.6" cy="16.2" rx="1.7" ry="1.9" fill="#4A2208"/><path d="M14.2 23.2c2.8.8 6.4-.1 8.2-2.2" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/>`,
  },
  {
    code: '[无语]', label: '斜眼无语', aliases: ['😒'], face: true,
    svg: `<path d="M10 13.6h4.6M21.4 13.6H26" stroke="#592B0B" stroke-width="1.9" stroke-linecap="round"/><circle cx="11.6" cy="16.4" r="1.6" fill="#4A2208"/><circle cx="21.6" cy="16.4" r="1.6" fill="#4A2208"/><path d="M14.4 24c2.1-1.3 5.1-1.3 7.2 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/>`,
  },
  {
    code: '[发呆]', label: '脸红发呆', aliases: ['😳'], face: true,
    svg: `${BLUSH}<circle cx="13" cy="15.8" r="3.4" fill="#FFF"/><circle cx="23" cy="15.8" r="3.4" fill="#FFF"/><circle cx="13" cy="15.8" r="1.6" fill="#3B1D08"/><circle cx="23" cy="15.8" r="1.6" fill="#3B1D08"/><path d="M15.4 24.2h5.2" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round"/>`,
  },
  {
    code: '[飞吻]', label: '飞吻比心', aliases: ['😘'], face: true,
    svg: `<path d="M10.4 15.6c1.2-1.5 3-1.5 4.2 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/><circle cx="22.8" cy="15.4" r="1.8" fill="#4A2208"/><path d="M17 21.4c2 0 2.4 1.7.8 2.3 1.7.6 1.2 2.4-.8 2.4" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/><path d="M26.5 26.8s-3-2-3-4.1c0-1.1.9-1.9 1.9-1.9.6 0 1.1.3 1.1.8 0-.5.5-.8 1.1-.8 1 0 1.9.8 1.9 1.9 0 2.1-3 4.1-3 4.1Z" fill="url(#heartGrad)"/>`,
  },
  {
    code: '[流泪]', label: '放声大哭', aliases: ['😭', '😢'], face: true,
    svg: `<path d="M10.2 13.2c1.4-.9 3-.8 4.4.3M25.8 13.2c-1.4-.9-3-.8-4.4.3" stroke="#592B0B" stroke-width="2" stroke-linecap="round" fill="none"/><path d="M10.6 16h4.2M21.2 16h4.2" stroke="#592B0B" stroke-width="2.2" stroke-linecap="round"/><rect x="11.1" y="17.2" width="3.2" height="11.2" rx="1.6" fill="url(#tearGrad)"/><rect x="21.7" y="17.2" width="3.2" height="11.2" rx="1.6" fill="url(#tearGrad)"/><ellipse cx="18" cy="24" rx="3.4" ry="3.8" fill="#7A1C1C"/>`,
  },
  {
    code: '[惊讶]', label: '抱脸呐喊', aliases: ['😱', '😨'], face: true,
    svg: `<path d="M18 3.6a14.4 14.4 0 0 1 14.2 13H3.8A14.4 14.4 0 0 1 18 3.6Z" fill="url(#coldSweatGrad)" opacity="0.68"/><ellipse cx="13" cy="14.8" rx="2.7" ry="3.3" fill="#FFF"/><ellipse cx="23" cy="14.8" rx="2.7" ry="3.3" fill="#FFF"/><circle cx="13" cy="15.2" r="1.3" fill="#3B1D08"/><circle cx="23" cy="15.2" r="1.3" fill="#3B1D08"/><ellipse cx="18" cy="23.8" rx="3.5" ry="4.8" fill="#591515"/><ellipse cx="7.5" cy="25.5" rx="2.8" ry="5.6" transform="rotate(-14 7.5 25.5)" fill="#FFE082" stroke="#D98A1C" stroke-width="1"/><ellipse cx="28.5" cy="25.5" rx="2.8" ry="5.6" transform="rotate(14 28.5 25.5)" fill="#FFE082" stroke="#D98A1C" stroke-width="1"/>`,
  },
  {
    code: '[破涕为笑]', label: '笑哭', aliases: ['😂', '🤣'], face: true,
    svg: `<path d="M9.8 14.5c1.4-1.6 3.5-1.6 4.8 0M21.4 14.5c1.3-1.6 3.4-1.6 4.8 0" stroke="#592B0B" stroke-width="2.2" stroke-linecap="round" fill="none"/><path d="M11.5 20.2h13c0 4.6-2.8 7.5-6.5 7.5s-6.5-2.9-6.5-7.5Z" fill="#7A1C1C"/><path d="M12.3 20.3h11.4" stroke="#FFF" stroke-width="2.1" stroke-linecap="round"/><path d="M14.5 25.3c1.6-1.4 5.4-1.4 7 0-1 1.5-2.2 2.2-3.5 2.2s-2.5-.7-3.5-2.2Z" fill="#FF6F6F"/><path d="M8.6 16.8c-2.2 1.5-3.4 3.7-2.2 5.2 1.1 1.3 3.2.5 3.6-1.7.3-1.3-.3-2.5-1.4-3.5ZM27.4 16.8c2.2 1.5 3.4 3.7 2.2 5.2-1.1 1.3-3.2.5-3.6-1.7-.3-1.3.3-2.5 1.4-3.5Z" fill="url(#tearGrad)"/>`,
  },
  {
    code: '[捂脸]', label: '捂脸哭笑', aliases: ['🤦', '😅'], face: true,
    svg: `<path d="M21.5 13.8c1.3-1.4 3.2-1.3 4.4.2" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/><path d="M8.6 15.8c-1.8 1.6-2.5 3.6-1.4 4.8 1 1.1 2.8.4 3.1-1.5.2-1.1-.4-2.3-1.7-3.3Z" fill="url(#tearGrad)"/><path d="M13 24.4c2.4 1.8 7 1.6 9.5-.5" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/><path d="M10.2 19.6c1.2-4.8 5.2-8.2 8.7-8.8 1.3-.2 2.2.8 1.7 2l-1.2 2.7 3.1-2.3c1.1-.8 2.3.2 1.7 1.4l-1.5 2.8 2.5-1.4c1-.5 2 .4 1.4 1.5-1.7 3.2-4.6 5.9-8.5 6.8-4.7 1-8.8-1.1-7.9-4.7Z" fill="#FFE08A" stroke="#D98A1C" stroke-width="1.25" stroke-linejoin="round"/>`,
  },
  {
    code: '[机智]', label: '机智思考', aliases: ['🤔'], face: true,
    svg: `<path d="M10.2 12.8c1.5-1.1 3.4-1 4.8.2M21 12.2c1.5-.8 3.5-.4 4.8.9" stroke="#592B0B" stroke-width="2" stroke-linecap="round" fill="none"/><ellipse cx="13.2" cy="16.5" rx="2.4" ry="2.2" fill="#FFF"/><ellipse cx="22.8" cy="16.5" rx="2.4" ry="2.2" fill="#FFF"/><circle cx="14.1" cy="16.5" r="1.35" fill="#3B1D08"/><circle cx="23.7" cy="16.5" r="1.35" fill="#3B1D08"/><path d="M14.5 22.4c2.6 1.4 5.8 1 8-.8" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/><circle cx="13.5" cy="27.2" r="3.1" fill="#FFE08A" stroke="#D98A1C" stroke-width="1.2"/><path d="M16 26.4h4.6c.9 0 1.5.7 1.5 1.4s-.6 1.4-1.5 1.4H15.5" fill="#FFE08A" stroke="#D98A1C" stroke-width="1.2" stroke-linecap="round"/>`,
  },
  {
    code: '[裂开]', label: '心态裂开', aliases: ['🤯', '💀'], face: true,
    svg: `${EYES_DOT}<path d="M13.5 23.8c2.6-.9 6.4-.9 9 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/><path d="M18.2 3.8 16.5 10l2.8 4.2-2.6 5.1 2.4 4.8-1.8 8.1" stroke="#4A2208" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  },
  {
    code: '[可怜]', label: '水汪汪可怜', aliases: ['🥺'], face: true,
    svg: `<path d="M10.2 12.6c1.4-1.2 3.2-1.4 4.8-.5M25.8 12.6c-1.4-1.2-3.2-1.4-4.8-.5" stroke="#592B0B" stroke-width="1.9" stroke-linecap="round" fill="none"/><circle cx="13.2" cy="17.2" r="3.4" fill="#3B1D08"/><circle cx="22.8" cy="17.2" r="3.4" fill="#3B1D08"/><circle cx="12.1" cy="16" r="1.3" fill="#FFF"/><circle cx="21.7" cy="16" r="1.3" fill="#FFF"/><circle cx="14.3" cy="18.3" r="0.65" fill="#FFF"/><circle cx="23.9" cy="18.3" r="0.65" fill="#FFF"/><path d="M15.4 24.4c1.5-1.1 3.7-1.1 5.2 0" stroke="#592B0B" stroke-width="2" stroke-linecap="round" fill="none"/>`,
  },
  {
    code: '[酷]', label: '墨镜大佬', aliases: ['😎'], face: true,
    svg: `<path d="M6.4 14.2h23.2" stroke="#1F242D" stroke-width="2.2" stroke-linecap="round"/><rect x="7.8" y="13.2" width="9" height="6.2" rx="2.6" fill="#1E232B"/><rect x="19.2" y="13.2" width="9" height="6.2" rx="2.6" fill="#1E232B"/><path d="M9.5 14.6h3.2M20.9 14.6h3.2" stroke="#FFF" stroke-width="1.2" stroke-linecap="round" opacity="0.65"/><path d="M13.8 23.4c2.4 2.1 6.5 1.9 8.8-.4" stroke="#592B0B" stroke-width="2.2" stroke-linecap="round" fill="none"/>`,
  },
  {
    code: '[吃瓜]', label: '前排吃瓜', aliases: [], face: true,
    svg: `${EYES_DOT}<path d="M8.5 20.8h19c-.6 5.6-4.5 9.4-9.5 9.4s-8.9-3.8-9.5-9.4Z" fill="#2E9E5B"/><path d="M10.1 20.8h15.8c-.6 4.2-3.7 7.1-7.9 7.1s-7.3-2.9-7.9-7.1Z" fill="#FF5C6C"/><circle cx="15" cy="23.4" r="0.7" fill="#2B1414"/><circle cx="18" cy="24.6" r="0.7" fill="#2B1414"/><circle cx="21" cy="23.4" r="0.7" fill="#2B1414"/>`,
  },
  {
    code: '[发怒]', label: '生气发火', aliases: ['😡', '😤'], face: true,
    svg: `<circle cx="18" cy="18" r="14.6" fill="url(#heartGrad)" opacity="0.52"/><path d="M9.8 12.6 15.2 15M26.2 12.6 20.8 15" stroke="#4A1208" stroke-width="2.3" stroke-linecap="round"/><circle cx="13.2" cy="16.8" r="1.7" fill="#3B0D08"/><circle cx="22.8" cy="16.8" r="1.7" fill="#3B0D08"/><path d="M13.6 24.4c2.2-2.1 6.6-2.1 8.8 0" stroke="#4A1208" stroke-width="2.2" stroke-linecap="round" fill="none"/>`,
  },
  {
    code: '[叹气]', label: '无奈叹气', aliases: ['😮‍💨'], face: true,
    svg: `<path d="M10.2 15.2c1.3 1.1 3 1.1 4.3 0M21.5 15.2c1.3 1.1 3 1.1 4.3 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/><path d="M14.6 22.8c2-1.2 4.8-1.2 6.8 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/><circle cx="25.5" cy="25.8" r="2.6" fill="#FFF" opacity="0.88"/><circle cx="28.6" cy="27.2" r="1.9" fill="#FFF" opacity="0.78"/>`,
  },
  {
    code: '[致敬]', label: '敬礼收到', aliases: ['🫡'], face: true,
    svg: `${EYES_DOT}<path d="M14.2 23.2c2.2 1.2 5.4 1.1 7.4-.3" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/><path d="M6.2 13.4 15.8 9.8c1.3-.5 2.4.7 1.8 1.9l-1.5 2.7H7.2c-1.3 0-2-1-1-1Z" fill="#FFE08A" stroke="#D98A1C" stroke-width="1.2" stroke-linejoin="round"/>`,
  },
  {
    code: '[流汗]', label: '擦汗', aliases: ['😥'], face: true,
    svg: `<path d="M10.5 16.4h4.4M21.1 16.4h4.4M14.2 23.6h7.6" stroke="#592B0B" stroke-width="2.15" stroke-linecap="round"/>${SWEAT_R}`,
  },
  {
    code: '[崇拜]', label: '星星眼', aliases: ['🥳'], face: true,
    svg: `<path d="M12.6 11.4 13.7 14l2.8.3-2.1 1.8.6 2.7-2.4-1.4-2.4 1.4.6-2.7-2.1-1.8 2.8-.3ZM23.4 11.4 24.5 14l2.8.3-2.1 1.8.6 2.7-2.4-1.4-2.4 1.4.6-2.7-2.1-1.8 2.8-.3Z" fill="#FF5964"/><path d="M12.8 21.5h10.4c0 3.7-2.3 5.9-5.2 5.9s-5.2-2.2-5.2-5.9Z" fill="#7A1C1C"/>`,
  },

  // ==================== 第 4 排：全套 iOS / QQ 3D 金色手势与眼神 ====================
  {
    code: '[加油]', label: '肌肉加油', aliases: ['💪'],
    svg: `<path d="M8.5 22.5c0-6.5 3.4-13.5 7.5-14.2 2.2-.3 3.6 1.5 2.6 3.5l-1.8 4.2c3.5-.8 7.5.2 9.8 3.2 2.2 2.9 1.6 7.5-2.2 9.2-4.8 2.1-15.9.8-15.9-5.9Z" fill="url(#faceGrad)" stroke="#D98A1C" stroke-width="1.2" stroke-linejoin="round"/>`,
  },
  {
    code: '[碰拳]', label: '出拳', aliases: ['👊'],
    svg: `<rect x="7.5" y="10.5" width="21" height="16" rx="6.5" fill="url(#faceGrad)" stroke="#D98A1C" stroke-width="1.2"/><path d="M12.8 11v8.5M18 11v8.5M23.2 11v8.5M9.5 20.5h14" stroke="#C87A14" stroke-width="1.35" stroke-linecap="round"/>`,
  },
  {
    code: '[强]', label: '大拇指赞', aliases: ['👍'],
    svg: `<rect x="6" y="16.5" width="5.8" height="13" rx="2.4" fill="#3B82F6"/><path d="M13.4 17.2 17.2 8.8c.7-1.6 2.8-1.8 3.6-.3.5.9.5 2.1.1 3.3l-.9 3h6.4c2 0 3.4 1.8 2.9 3.7l-1.9 7.8c-.4 1.6-1.8 2.7-3.5 2.7H15.2c-1 0-1.8-.8-1.8-1.8v-10Z" fill="url(#faceGrad)" stroke="#E08E1B" stroke-width="1.15"/>`,
  },
  {
    code: '[鼓掌]', label: '鼓掌叫好', aliases: ['👏'],
    svg: `<path d="M11 7.2 9.2 5.4M16 6.2V4M21 7.2l1.8-1.8" stroke="#60A5FA" stroke-width="1.8" stroke-linecap="round"/><ellipse cx="15.2" cy="20.5" rx="5.6" ry="8.8" transform="rotate(-24 15.2 20.5)" fill="#FFD970" stroke="#D98A1C" stroke-width="1.15"/><ellipse cx="20.2" cy="20.2" rx="5.6" ry="8.8" transform="rotate(-14 20.2 20.2)" fill="url(#faceGrad)" stroke="#D98A1C" stroke-width="1.15"/>`,
  },
  {
    code: '[弱]', label: '倒赞', aliases: ['👎'],
    svg: `<rect x="6" y="7.5" width="5.8" height="13" rx="2.4" fill="#64748B"/><path d="M13.4 19.8 17.2 28.2c.7 1.6 2.8 1.8 3.6.3.5-.9.5-2.1.1-3.3l-.9-3h6.4c2 0 3.4-1.8 2.9-3.7l-1.9-7.8c-.4-1.6-1.8-2.7-3.5-2.7H15.2c-1 0-1.8.8-1.8 1.8v10Z" fill="url(#faceGrad)" stroke="#E08E1B" stroke-width="1.15"/>`,
  },
  {
    code: '[祈祷]', label: '双手合十', aliases: ['🙏'],
    svg: `<path d="M18 6.5 12.2 22.5h5.8ZM18 6.5l5.8 16H18Z" fill="url(#faceGrad)" stroke="#D98A1C" stroke-width="1.15" stroke-linejoin="round"/><path d="M9.2 29.5 12.2 22.5h5.2l-1.5 7ZM26.8 29.5l-3-7h-5.2l1.5 7Z" fill="#3B82F6"/>`,
  },
  {
    code: '[OK手势]', label: 'OK没问题', aliases: ['👌'],
    svg: `<path d="M19.5 6.8c1 0 1.8.8 1.8 1.8v8.4l2.2-7.8c.3-1 1.3-1.6 2.3-1.3s1.6 1.3 1.3 2.3L24.4 20c-.8 5.6-4.5 9.6-9.4 9.6-4.8 0-8-3.5-8-7.8 0-3.8 2.8-6.8 6.4-6.8 2.8 0 4.8 1.6 5.2 4.2V8.6c0-1 .8-1.8 1.8-1.8Z" fill="url(#faceGrad)" stroke="#D98A1C" stroke-width="1.15"/><circle cx="13.5" cy="21.2" r="2.7" fill="#18261F"/>`,
  },
  {
    code: '[指上]', label: '重点指上', aliases: ['👆'],
    svg: `<path d="M16.2 6.2c0-1.2 1-2.1 2.1-2.1s2.1.9 2.1 2.1v8.8h3.8c2.8 0 4.8 2.2 4.8 5v4.2c0 3.8-3 6.8-6.8 6.8h-5.2c-3.8 0-6.8-3-6.8-6.8v-4.6c0-1.8 1.5-3.2 3.2-3.2h2.8V6.2Z" fill="url(#faceGrad)" stroke="#D98A1C" stroke-width="1.15"/>`,
  },
  {
    code: '[抱拳]', label: '抱拳感谢', aliases: ['🤝'],
    svg: `<ellipse cx="13.8" cy="19.5" rx="6.2" ry="7.4" fill="url(#faceGrad)" stroke="#D98A1C" stroke-width="1.15"/><ellipse cx="22.2" cy="19.5" rx="6.2" ry="7.4" fill="#FFD970" stroke="#D98A1C" stroke-width="1.15"/><path d="M19 14.5h4.2M19 17.8h4.8M19 21.1h4.5" stroke="#C87A14" stroke-width="1.4" stroke-linecap="round"/><rect x="7.5" y="25.2" width="21" height="4.8" rx="2.4" fill="#34B378"/>`,
  },
  {
    code: '[暗中观察]', label: '大眼睛', aliases: ['👀'],
    svg: `<ellipse cx="12.2" cy="18" rx="5.8" ry="8.4" fill="#FFF" stroke="#CBD5E1" stroke-width="1.2"/><ellipse cx="23.8" cy="18" rx="5.8" ry="8.4" fill="#FFF" stroke="#CBD5E1" stroke-width="1.2"/><circle cx="10.8" cy="18.4" r="3.1" fill="#291A10"/><circle cx="22.4" cy="18.4" r="3.1" fill="#291A10"/><circle cx="11.7" cy="17.2" r="1" fill="#FFF"/><circle cx="23.3" cy="17.2" r="1" fill="#FFF"/>`,
  },

  // ==================== 第 5~6 排：QQ 面板同款美食饮品、玫瑰礼花与高频符号 ====================
  {
    code: '[拉面]', label: '热腾拉面', aliases: ['🍜'],
    svg: `<path d="M15 7h15M15 10h15" stroke="#B45309" stroke-width="1.7" stroke-linecap="round"/><path d="M17 9v9M20 9v9M23 9v9" stroke="#FDE047" stroke-width="1.8" stroke-linecap="round"/><path d="M6.5 18h23c-.8 7.2-5.4 11.4-11.5 11.4S7.3 25.2 6.5 18Z" fill="#FFF" stroke="#CBD5E1" stroke-width="1.2"/><path d="M8 21h20" stroke="#EF4444" stroke-width="2"/>`,
  },
  {
    code: '[刨冰]', label: '草莓刨冰', aliases: ['🍧'],
    svg: `<path d="M23 7.5 27.5 15" stroke="#38BDF8" stroke-width="2.4" stroke-linecap="round"/><path d="M9.5 17.5c1-5.8 4.4-9.2 8.5-9.2s7.5 3.4 8.5 9.2Z" fill="url(#heartGrad)"/><path d="M7.5 17.5h21c-1.2 5.2-4.8 7.8-10.5 7.8s-9.3-2.6-10.5-7.8Z" fill="#E2E8F0"/><path d="M18 25.2v4.5M13 29.8h10" stroke="#94A3B8" stroke-width="2.2" stroke-linecap="round"/>`,
  },
  {
    code: '[面包]', label: '烤吐司', aliases: ['🍞'],
    svg: `<path d="M8.5 14.5c-1.5-4.5 2.5-7.5 9.5-7.5s11 3 9.5 7.5v13a2.5 2.5 0 0 1-2.5 2.5H11a2.5 2.5 0 0 1-2.5-2.5Z" fill="#D97706"/><path d="M10.8 15c-1.1-3.4 2-5.6 7.2-5.6s8.3 2.2 7.2 5.6v11.5H10.8Z" fill="#FEF3C7"/>`,
  },
  {
    code: '[啤酒]', label: '冰镇扎啤', aliases: ['🍺'],
    svg: `<path d="M24.5 15h3.5a2.8 2.8 0 0 1 2.8 2.8v4.8a2.8 2.8 0 0 1-2.8 2.8h-3.5" stroke="#CBD5E1" stroke-width="2.4" fill="none"/><rect x="9" y="12" width="15.5" height="18" rx="3" fill="url(#faceGrad)" stroke="#D98A1C" stroke-width="1.2"/><path d="M8.5 12.2c0-2.6 2.2-4.4 4.6-3.7 1.1-1.8 3.6-1.9 4.8-.2 2-.4 3.8 1.2 3.4 3.9Z" fill="#FFF"/>`,
  },
  {
    code: '[干杯]', label: '碰杯庆祝', aliases: ['🍻'],
    svg: `<rect x="7.4" y="12.5" width="9.2" height="15.5" rx="2.6" transform="rotate(-7 12 20)" fill="url(#faceGrad)" stroke="#D98A1C" stroke-width="1.15"/><rect x="19.4" y="12.5" width="9.2" height="15.5" rx="2.6" transform="rotate(7 24 20)" fill="url(#faceGrad)" stroke="#D98A1C" stroke-width="1.15"/><path d="M7.6 12.2c0-2 1.8-3.4 3.6-2.9.8-1.4 2.8-1.5 3.7-.1 1.5-.3 2.8.9 2.6 2.5ZM19.2 12.2c0-2 1.8-3.4 3.6-2.9.8-1.4 2.8-1.5 3.7-.1 1.5-.3 2.8.9 2.6 2.5Z" fill="#FFF"/>`,
  },
  {
    code: '[咖啡]', label: '热咖啡', aliases: ['☕', '🍵'],
    svg: `<ellipse cx="18" cy="27.5" rx="11.5" ry="2.8" fill="#CBD5E1"/><path d="M25.5 16.5h2.8a2.6 2.6 0 0 1 0 5.2h-2.8" stroke="#F8FAFC" stroke-width="2.2" fill="none"/><path d="M9.5 14.5h16.5c-.5 7.5-3.6 11.5-8.2 11.5s-7.8-4-8.3-11.5Z" fill="#F8FAFC"/><ellipse cx="17.8" cy="14.5" rx="8.1" ry="2.4" fill="#6F4E37"/>`,
  },
  {
    code: '[苹果]', label: '红苹果', aliases: ['🍎'],
    svg: `<path d="M18 10.5V6.8" stroke="#78350F" stroke-width="2.2" stroke-linecap="round"/><path d="M18.4 8.5c2.5-2.6 5.6-2.2 6.2.4-1.8 2-4.4 1.8-6.2-.4Z" fill="#22C55E"/><path d="M18 11.8c-3.2-1.8-9.2-.2-9.2 6.8 0 6.2 4.2 11.6 7.4 11.6 1.1 0 1.4-.5 1.8-.5s.7.5 1.8.5c3.2 0 7.4-5.4 7.4-11.6 0-7-6-8.6-9.2-6.8Z" fill="url(#heartGrad)"/>`,
  },
  {
    code: '[草莓]', label: '甜草莓', aliases: ['🍓'],
    svg: `<path d="M11 11.8c0-3 14-3 14 0 2.5 5-3.2 17.8-7 17.8s-9.5-12.8-7-17.8Z" fill="url(#heartGrad)"/><path d="M12.5 10.2 18 13l5.5-2.8-3.5-2.6L18 9.2l-2-1.6Z" fill="#22C55E"/><circle cx="15.5" cy="17" r="0.8" fill="#FEF08A"/><circle cx="20.5" cy="17" r="0.8" fill="#FEF08A"/><circle cx="18" cy="22" r="0.8" fill="#FEF08A"/>`,
  },
  {
    code: '[西瓜]', label: '冰西瓜', aliases: ['🍉'],
    svg: `<path d="M6.5 14.5 28.5 24.5c-4.5 6.8-13.5 8.5-19.8 3.2-3.4-2.8-4.5-7.8-2.2-13.2Z" fill="#22C55E"/><path d="M8.5 15.4 26.6 23.6c-3.8 5.2-11.2 6.5-16.4 2.2-2.6-2.2-3.5-6-1.7-10.4Z" fill="#FF4D6D"/><circle cx="14.5" cy="21.5" r="0.85" fill="#1F2937"/><circle cx="18.5" cy="23.5" r="0.85" fill="#1F2937"/>`,
  },
  {
    code: '[玫瑰]', label: '红玫瑰', aliases: ['🌹'],
    svg: `<path d="M18 19v12" stroke="#2EAD63" stroke-width="2.6" stroke-linecap="round"/><path d="M18 24.5c3.5-2.6 6.8-2.2 7.4.2-1.8 2.2-4.6 2.2-7.4-.2ZM18 26.2c-3.5-2.4-6.5-2-7.1.3 1.8 2.1 4.4 2.1 7.1-.3Z" fill="#37C471"/><path d="M11.5 12.2c0-4.2 3-7.2 6.5-7.2s6.5 3 6.5 7.2c0 4.5-3 7.6-6.5 7.6s-6.5-3.1-6.5-7.6Z" fill="url(#heartGrad)"/><path d="M14 10.2c2.2 1.8 5.8 1.8 8 0" stroke="#FFE3E6" stroke-width="1.4" stroke-linecap="round" fill="none" opacity="0.7"/>`,
  },
  {
    code: '[庆祝]', label: '礼花庆祝', aliases: ['🎉'],
    svg: `<path d="M7.2 28.8 13.6 12.4 23.6 22.4Z" fill="url(#faceGrad)" stroke="#E08E1B" stroke-width="1.1" stroke-linejoin="round"/><circle cx="21.5" cy="9.5" r="2" fill="#FF5E7E"/><circle cx="27.8" cy="14.5" r="1.8" fill="#38BDF8"/><circle cx="16.2" cy="6.8" r="1.6" fill="#34D399"/><path d="M24.2 7.2c1.8-1.4 3.8-1.2 5 .4" stroke="#A78BFA" stroke-width="2" stroke-linecap="round" fill="none"/>`,
  },
  {
    code: '[爱心礼]', label: '丝带爱心', aliases: ['💝'],
    svg: `<path d="M18 30.2S5.4 22.6 5.4 13.4C5.4 9.2 8.7 6 12.7 6c2.4 0 4.3 1.2 5.3 2.9C19 7.2 20.9 6 23.3 6c4 0 7.3 3.2 7.3 7.4 0 9.2-12.6 16.8-12.6 16.8Z" fill="url(#heartGrad)"/><path d="M7 16.5h22M18 8.9v20.5" stroke="#FDE047" stroke-width="2.6"/><circle cx="18" cy="16.5" r="2.6" fill="#FACC15"/>`,
  },
  {
    code: '[爱心]', label: '红心', aliases: ['❤️', '💖', '💓'],
    svg: `<path d="M18 30.2S5.4 22.6 5.4 13.4C5.4 9.2 8.7 6 12.7 6c2.4 0 4.3 1.2 5.3 2.9C19 7.2 20.9 6 23.3 6c4 0 7.3 3.2 7.3 7.4 0 9.2-12.6 16.8-12.6 16.8Z" fill="url(#heartGrad)"/><ellipse cx="12.2" cy="11.2" rx="2.8" ry="1.5" transform="rotate(-28 12.2 11.2)" fill="#FFF" opacity="0.45"/>`,
  },
  {
    code: '[炸弹]', label: '排雷炸弹', aliases: ['💣'],
    svg: `<path d="M23.5 11.5c2-2.6 4.5-2.6 6.2-1" stroke="#F59E0B" stroke-width="2.1" stroke-linecap="round" fill="none"/><circle cx="30" cy="10.5" r="2.2" fill="#FDE047"/><circle cx="16.5" cy="20.5" r="10.5" fill="#1E293B"/><ellipse cx="13.2" cy="16.2" rx="3" ry="1.6" transform="rotate(-32 13.2 16.2)" fill="#FFF" opacity="0.35"/>`,
  },
  {
    code: '[闪亮]', label: '星光闪闪', aliases: ['✨', '🌟'],
    svg: `<path d="M15.5 5.5 18 13.2l7.7 2.5-7.7 2.5-2.5 7.7-2.5-7.7-7.7-2.5 7.7-2.5Z" fill="url(#faceGrad)"/><path d="M26.8 19.5 28 23.2l3.7 1.2-3.7 1.2-1.2 3.7-1.2-3.7-3.7-1.2 3.7-1.2Z" fill="#FEF08A"/>`,
  },
  {
    code: '[疾风]', label: '溜了溜了', aliases: ['💨'],
    svg: `<path d="M6.5 15h14.5a3.5 3.5 0 1 0-3.2-4.8M8.5 19.5h18a3.8 3.8 0 1 1-3.4 5.4M10.5 24h9.5" stroke="#BAE6FD" stroke-width="2.6" stroke-linecap="round" fill="none"/>`,
  },
  {
    code: '[汗滴]', label: '水滴', aliases: ['💦'],
    svg: `<path d="M14.5 7.5c3.5 4.5 5 8.5 2.2 11.2-2.4 2.2-6.6.2-6.6-4 0-2.5 1.8-4.8 4.4-7.2ZM25.2 16.5c2.8 3.6 4 6.8 1.8 9-2 1.8-5.3.2-5.3-3.2 0-2 1.4-3.8 3.5-5.8Z" fill="url(#tearGrad)"/>`,
  },
  {
    code: '[火]', label: '高能火热', aliases: ['🔥', '⚡', '🚀'],
    svg: `<path d="M18.6 4.6c1.6 4.2-.8 6.8-.8 9.2 0 1.7 1.4 2.8 2.8 2.1 1.3-.6 2-2 2.2-3.6 3.5 2.7 5.6 6.7 5.2 11.2-.5 5.1-4.8 8.7-10 8.7-5.5 0-9.8-4.1-9.8-9.6 0-5.2 3.4-8.8 6.4-11.6 1.7-1.6 3.3-3.7 4-6.4Z" fill="url(#flameGrad)"/><path d="M18.2 18.4c1.6 2.1 3.6 4.3 3.4 7.3-.2 2.4-1.9 4.1-4 4.1s-3.9-1.7-3.9-4c0-2.6 2-4.8 4.5-7.4Z" fill="#FFF3B0"/>`,
  },
  {
    code: '[困]', label: '晚安Zzz', aliases: ['💤'],
    svg: `<path d="M20.5 7.5h8.5l-8.5 8.5h8.5M12.5 16.5h6.5L12.5 23h6.5M6.5 24.5h4.8l-4.8 5h4.8" stroke="#60A5FA" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  },
  {
    code: '[便便]', label: '微笑便便', aliases: ['💩'],
    svg: `<path d="M18 6.5c2 2 1 4.2 3.5 4.8 3.5.8 4.5 4.2 2.5 5.8 4.2 1.2 5.2 6.8.5 8.8-4.5 1.8-12.5 1.8-17 0-4.7-2-3.7-7.6.5-8.8-2-1.6-1-5 2.5-5.8 2.5-.6 1.5-2.8 3.5-4.8 1.5-1.2 2.8-.8 4 0Z" fill="#854D0E"/><circle cx="14.5" cy="18.8" r="1.8" fill="#FFF"/><circle cx="21.5" cy="18.8" r="1.8" fill="#FFF"/><circle cx="14.5" cy="18.8" r="0.9" fill="#1F2937"/><circle cx="21.5" cy="18.8" r="0.9" fill="#1F2937"/><path d="M15 23.2c1.8 1.6 4.2 1.6 6 0" stroke="#FFF" stroke-width="1.8" stroke-linecap="round" fill="none"/>`,
  },
  {
    code: '[打针]', label: '肾上腺素', aliases: ['💉', '💊'],
    svg: `<path d="M25.5 10.5 29.5 6.5M9.5 26.5l-3.5 3.5" stroke="#94A3B8" stroke-width="2.2" stroke-linecap="round"/><rect x="11" y="13.5" width="14" height="7" rx="2" transform="rotate(-45 18 17)" fill="#E0F2FE" stroke="#64748B" stroke-width="1.3"/><rect x="12" y="16" width="7" height="5" transform="rotate(-45 15.5 18.5)" fill="#F43F5E"/>`,
  },
  {
    code: '[信箱]', label: '投递信箱', aliases: ['📫'],
    svg: `<rect x="16.2" y="21" width="3.6" height="9.5" fill="#78350F"/><path d="M7.5 15.5a6.5 6.5 0 0 1 6.5-6.5h8a6.5 6.5 0 0 1 6.5 6.5V22H7.5Z" fill="#3B82F6"/><path d="M19.5 13.5V7.5h4.5v3h-4.5" stroke="#EF4444" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="#EF4444"/>`,
  },

  // ==================== 第 7 排：QQ 面板同款治愈萌宠与趣味图标 ====================
  {
    code: '[旺柴]', label: '可爱小狗', aliases: ['🐕', '🐶'],
    svg: `<path d="M7.5 13.5 10.2 5.4c.4-1.1 1.7-1.3 2.5-.4l4.4 4.8ZM28.5 13.5 25.8 5.4c-.4-1.1-1.7-1.3-2.5-.4l-4.4 4.8Z" fill="#E59A3C"/><circle cx="18" cy="19.2" r="13.2" fill="url(#shibaGrad)"/><ellipse cx="18" cy="22.8" rx="9.4" ry="7.4" fill="#FFF7E8"/><circle cx="14.3" cy="17.4" r="1.65" fill="#2D1B10"/><circle cx="23.1" cy="17.4" r="1.65" fill="#2D1B10"/><ellipse cx="18.3" cy="20.7" rx="1.9" ry="1.35" fill="#2D1B10"/><path d="M14.5 24c2.1 1.6 5.9 1.4 8.2-.7" stroke="#2D1B10" stroke-width="1.9" stroke-linecap="round" fill="none"/>`,
  },
  {
    code: '[小猫]', label: '软萌猫咪', aliases: ['🐱'],
    svg: `<path d="M8 15.5 9.8 6.5l6.5 4.8ZM28 15.5 26.2 6.5l-6.5 4.8Z" fill="#FDBA74"/><circle cx="18" cy="20" r="12" fill="#FED7AA"/><circle cx="13.8" cy="18.6" r="1.7" fill="#3B1D08"/><circle cx="22.2" cy="18.6" r="1.7" fill="#3B1D08"/><path d="M16.6 22.4c.8.9 2 .9 2.8 0" stroke="#F43F5E" stroke-width="1.8" stroke-linecap="round" fill="none"/>`,
  },
  {
    code: '[青蛙]', label: '开心青蛙', aliases: ['🐸'],
    svg: `<circle cx="11.5" cy="11.5" r="4.4" fill="#4ADE80"/><circle cx="24.5" cy="11.5" r="4.4" fill="#4ADE80"/><circle cx="11.5" cy="11.5" r="2" fill="#14532D"/><circle cx="24.5" cy="11.5" r="2" fill="#14532D"/><ellipse cx="18" cy="21" rx="13" ry="9.5" fill="#4ADE80"/><ellipse cx="18" cy="24.2" rx="9.5" ry="5" fill="#DCFCE7"/><path d="M12.5 21.8c3 2.5 8 2.5 11 0" stroke="#14532D" stroke-width="2" stroke-linecap="round" fill="none"/>`,
  },
  {
    code: '[幽灵]', label: '吐舌小幽灵', aliases: ['👻'],
    svg: `<path d="M9 17a9 9 0 0 1 18 0v12l-3-2.5-3 2.5-3-2.5-3 2.5-3-2.5-3 2.5Z" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.2"/><circle cx="14.5" cy="16" r="1.7" fill="#1E293B"/><circle cx="21.5" cy="16" r="1.7" fill="#1E293B"/><path d="M15.8 20.5h4.4v3.4a2.2 2.2 0 0 1-4.4 0Z" fill="#FF6B81"/>`,
  },
  {
    code: '[小猪]', label: '粉红小猪', aliases: ['🐷'],
    svg: `<path d="M7.5 12.5 9.5 6.8l5.5 3.4ZM28.5 12.5 26.5 6.8 21 10.2Z" fill="#F472B6"/><circle cx="18" cy="19.5" r="12" fill="#FBCFE8"/><circle cx="13.5" cy="16.8" r="1.6" fill="#3F1D2B"/><circle cx="22.5" cy="16.8" r="1.6" fill="#3F1D2B"/><ellipse cx="18" cy="21.8" rx="4.6" ry="3.2" fill="#F472B6"/><circle cx="16.5" cy="21.8" r="0.9" fill="#831843"/><circle cx="19.5" cy="21.8" r="0.9" fill="#831843"/>`,
  },
  {
    code: '[鲸鱼]', label: '喷水小鲸鱼', aliases: ['🐳'],
    svg: `<path d="M16 9.5c-1-3-3.5-3.8-4.8-2.5M17.5 9.5c1-3 3.5-3.8 4.8-2.5" stroke="#7DD3FC" stroke-width="2" stroke-linecap="round" fill="none"/><path d="M6.5 21.5c0-6.5 5-10.5 11.5-10.5 5.5 0 9.2 3.5 9.8 8.5l3.8-2.5-1.4 6.8c-2 3.4-6.5 5.2-12.2 5.2-6.8 0-11.5-3-11.5-7.5Z" fill="#38BDF8"/><circle cx="12.5" cy="19.5" r="1.5" fill="#0F172A"/>`,
  },
  {
    code: '[太阳]', label: '晴朗暖阳', aliases: ['☀️'],
    svg: `<g stroke="#F59E0B" stroke-width="2.2" stroke-linecap="round"><path d="M18 4.5v3M18 28.5v3M4.5 18h3M28.5 18h3M8.5 8.5l2.2 2.2M25.3 25.3l2.2 2.2M27.5 8.5l-2.2 2.2M10.7 25.3l-2.2 2.2"/></g><circle cx="18" cy="18" r="7.5" fill="url(#faceGrad)"/>`,
  },
  {
    code: '[水枪]', label: '滋水枪', aliases: ['🔫'],
    svg: `<rect x="7" y="12.5" width="17" height="6.8" rx="3" fill="#4ADE80"/><path d="M19.5 19.3 22 28.2h5.2l-2.2-8.9Z" fill="#22C55E"/><rect x="10.5" y="9.5" width="8.5" height="3.5" rx="1.7" fill="#FACC15"/><rect x="5.2" y="14.2" width="2.5" height="3.4" rx="1" fill="#FB923C"/>`,
  },
  {
    code: '[满分]', label: '100分推荐', aliases: ['💯'],
    svg: `<text x="18" y="21" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="900" font-size="15.5" fill="#EF4444" transform="rotate(-8 18 18)">100</text><path d="M7.5 25.5c6-1.8 14.5-2.2 21-1.2M9.5 28.8c5.5-1.4 12.5-1.6 17.5-.8" stroke="#EF4444" stroke-width="2.1" stroke-linecap="round" fill="none"/>`,
  },
  {
    code: '[OK]', label: '认证通过', aliases: ['✅', '📌'],
    svg: `<circle cx="18" cy="18" r="13.2" fill="url(#emeraldGrad)"/><path d="M12.2 18.4 16.3 22.5 24.4 13.8" stroke="#FFF" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  },
];

const BY_CODE = new Map<string, SocialSticker>();
const BY_ALIAS = new Map<string, SocialSticker>();

for (const s of SOCIAL_STICKERS) {
  BY_CODE.set(s.code, s);
  for (const al of s.aliases ?? []) {
    BY_ALIAS.set(al, s);
  }
}

const EXTRA_UNICODE_TO_CODE: Record<string, string> = {
  '🔦': '[机智]',
  '🚁': '[庆祝]',
  '🎮': '[酷]',
  '🧭': '[OK]',
};
for (const [uni, code] of Object.entries(EXTRA_UNICODE_TO_CODE)) {
  const st = BY_CODE.get(code);
  if (st) BY_ALIAS.set(uni, st);
}

export type CommentToken =
  | { kind: 'text'; value: string }
  | { kind: 'sticker'; sticker: SocialSticker };

const TOKEN_REGEX = new RegExp(
  `(\\[[^\\[\\]\\s]{1,6}\\])|(${Array.from(BY_ALIAS.keys())
    .sort((a, b) => b.length - a.length)
    .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')})`,
  'g',
);

export function tokenizeCommentWithStickers(raw: string): CommentToken[] {
  if (!raw) return [];
  const out: CommentToken[] = [];
  let lastIdx = 0;
  for (const match of raw.matchAll(TOKEN_REGEX)) {
    const idx = match.index ?? 0;
    const hit = match[0];
    const sticker = BY_CODE.get(hit) ?? BY_ALIAS.get(hit);
    if (!sticker) continue;
    if (idx > lastIdx) {
      out.push({ kind: 'text', value: raw.slice(lastIdx, idx) });
    }
    out.push({ kind: 'sticker', sticker });
    lastIdx = idx + hit.length;
  }
  if (lastIdx < raw.length) {
    out.push({ kind: 'text', value: raw.slice(lastIdx) });
  }
  return out;
}

/** 清理标签前缀里遗留的生硬 Windows 系统 Emoji */
export function stripRawWindowsEmojiPrefix(label: string): string {
  return label.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D]+\s*/u, '').trim() || label;
}
