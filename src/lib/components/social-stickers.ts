// Apple iOS / 微信日常社交风格高精 3D 柔光黄脸与社交表情矢量库（零外部请求，彻底告别 Windows 生硬系统 Emoji）

export interface SocialSticker {
  /** 评论文本内存储的微信风格短码，如 [捂脸] [旺柴] */
  code: string;
  /** 悬停提示名 */
  label: string;
  /** 分组：daily=日常高频, mood=情绪吐槽, social=点赞互动 */
  group: 'daily' | 'mood' | 'social';
  /** 兼容历史评论里的 Unicode Emoji 自动映射为柔光贴纸 */
  aliases?: string[];
  /** 内联 SVG 内部图形（统一 36x36 viewBox，自带 iOS/微信 3D 暖黄球体高光底） */
  face?: boolean;
  svg: string;
}

export const SOCIAL_STICKERS: SocialSticker[] = [
  // ==================== 日常高频（微信/iOS 灵魂黄脸） ====================
  {
    code: '[微笑]',
    label: '微笑',
    group: 'daily',
    aliases: ['😊', '😀', '🙂'],
    face: true,
    svg: `
      <ellipse cx="11.5" cy="20.5" rx="3.2" ry="1.9" fill="#FF7E79" opacity="0.55"/>
      <ellipse cx="24.5" cy="20.5" rx="3.2" ry="1.9" fill="#FF7E79" opacity="0.55"/>
      <path d="M10.5 15.2c.9-1.5 2.7-1.5 3.6 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/>
      <path d="M21.9 15.2c.9-1.5 2.7-1.5 3.6 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/>
      <path d="M13.2 22.2c2.2 2.6 7.4 2.6 9.6 0" stroke="#592B0B" stroke-width="2.2" stroke-linecap="round" fill="none"/>
    `,
  },
  {
    code: '[破涕为笑]',
    label: '破涕为笑',
    group: 'daily',
    aliases: ['😂', '🤣'],
    face: true,
    svg: `
      <path d="M9.8 14.5c1.4-1.6 3.5-1.6 4.8 0" stroke="#592B0B" stroke-width="2.2" stroke-linecap="round" fill="none"/>
      <path d="M21.4 14.5c1.3-1.6 3.4-1.6 4.8 0" stroke="#592B0B" stroke-width="2.2" stroke-linecap="round" fill="none"/>
      <path d="M11.5 20.2h13c0 4.6-2.8 7.5-6.5 7.5s-6.5-2.9-6.5-7.5Z" fill="#7A1C1C"/>
      <path d="M12.3 20.3h11.4" stroke="#FFF" stroke-width="2.1" stroke-linecap="round"/>
      <path d="M14.5 25.3c1.6-1.4 5.4-1.4 7 0-1 1.5-2.2 2.2-3.5 2.2s-2.5-.7-3.5-2.2Z" fill="#FF6F6F"/>
      <path d="M8.6 16.8c-2.2 1.5-3.4 3.7-2.2 5.2 1.1 1.3 3.2.5 3.6-1.7.3-1.3-.3-2.5-1.4-3.5Z" fill="url(#tearGrad)"/>
      <path d="M27.4 16.8c2.2 1.5 3.4 3.7 2.2 5.2-1.1 1.3-3.2.5-3.6-1.7-.3-1.3.3-2.5 1.4-3.5Z" fill="url(#tearGrad)"/>
    `,
  },
  {
    code: '[捂脸]',
    label: '捂脸',
    group: 'daily',
    aliases: ['🤦', '😅'],
    face: true,
    svg: `
      <path d="M21.5 13.8c1.3-1.4 3.2-1.3 4.4.2" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/>
      <path d="M8.6 15.8c-1.8 1.6-2.5 3.6-1.4 4.8 1 1.1 2.8.4 3.1-1.5.2-1.1-.4-2.3-1.7-3.3Z" fill="url(#tearGrad)"/>
      <path d="M13 24.4c2.4 1.8 7 1.6 9.5-.5" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/>
      <path d="M10.2 19.6c1.2-4.8 5.2-8.2 8.7-8.8 1.3-.2 2.2.8 1.7 2l-1.2 2.7 3.1-2.3c1.1-.8 2.3.2 1.7 1.4l-1.5 2.8 2.5-1.4c1-.5 2 .4 1.4 1.5-1.7 3.2-4.6 5.9-8.5 6.8-4.7 1-8.8-1.1-7.9-4.7Z" fill="#FFE08A" stroke="#D98A1C" stroke-width="1.25" stroke-linejoin="round"/>
    `,
  },
  {
    code: '[旺柴]',
    label: '旺柴',
    group: 'daily',
    aliases: ['🐕', '🐶'],
    face: false,
    svg: `
      <path d="M7.5 13.5 10.2 5.4c.4-1.1 1.7-1.3 2.5-.4l4.4 4.8Z" fill="#E59A3C"/>
      <path d="M28.5 13.5 25.8 5.4c-.4-1.1-1.7-1.3-2.5-.4l-4.4 4.8Z" fill="#E59A3C"/>
      <circle cx="18" cy="19.2" r="13.2" fill="url(#shibaGrad)"/>
      <ellipse cx="18" cy="22.8" rx="9.4" ry="7.4" fill="#FFF7E8"/>
      <ellipse cx="13.6" cy="15.2" rx="1.9" ry="1.3" fill="#FFF7E8"/>
      <ellipse cx="22.4" cy="15.2" rx="1.9" ry="1.3" fill="#FFF7E8"/>
      <circle cx="14.3" cy="17.4" r="1.65" fill="#2D1B10"/>
      <circle cx="23.1" cy="17.4" r="1.65" fill="#2D1B10"/>
      <circle cx="14.8" cy="16.9" r="0.55" fill="#FFF"/>
      <circle cx="23.6" cy="16.9" r="0.55" fill="#FFF"/>
      <ellipse cx="18.3" cy="20.7" rx="1.9" ry="1.35" fill="#2D1B10"/>
      <path d="M14.5 24c2.1 1.6 5.9 1.4 8.2-.7" stroke="#2D1B10" stroke-width="1.9" stroke-linecap="round" fill="none"/>
      <ellipse cx="10.8" cy="21.5" rx="2.2" ry="1.2" fill="#FF8B8B" opacity="0.55"/>
      <ellipse cx="25.2" cy="21.5" rx="2.2" ry="1.2" fill="#FF8B8B" opacity="0.55"/>
    `,
  },
  {
    code: '[机智]',
    label: '机智',
    group: 'daily',
    aliases: ['🤔', '😏'],
    face: true,
    svg: `
      <path d="M10.2 12.8c1.5-1.1 3.4-1 4.8.2" stroke="#592B0B" stroke-width="2" stroke-linecap="round" fill="none"/>
      <path d="M21 12.2c1.5-.8 3.5-.4 4.8.9" stroke="#592B0B" stroke-width="2" stroke-linecap="round" fill="none"/>
      <ellipse cx="13.2" cy="16.5" rx="2.4" ry="2.2" fill="#FFF"/>
      <ellipse cx="22.8" cy="16.5" rx="2.4" ry="2.2" fill="#FFF"/>
      <circle cx="14.1" cy="16.5" r="1.35" fill="#3B1D08"/>
      <circle cx="23.7" cy="16.5" r="1.35" fill="#3B1D08"/>
      <path d="M14.5 22.4c2.6 1.4 5.8 1 8-.8" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/>
      <circle cx="13.5" cy="27.2" r="3.1" fill="#FFE08A" stroke="#D98A1C" stroke-width="1.2"/>
      <path d="M16 26.4h4.6c.9 0 1.5.7 1.5 1.4s-.6 1.4-1.5 1.4H15.5" fill="#FFE08A" stroke="#D98A1C" stroke-width="1.2" stroke-linecap="round"/>
    `,
  },
  {
    code: '[吃瓜]',
    label: '吃瓜',
    group: 'daily',
    aliases: ['🍉', '👀'],
    face: true,
    svg: `
      <circle cx="13.6" cy="15.2" r="1.7" fill="#4A2208"/>
      <circle cx="22.8" cy="15.2" r="1.7" fill="#4A2208"/>
      <circle cx="14.2" cy="14.7" r="0.6" fill="#FFF"/>
      <circle cx="23.4" cy="14.7" r="0.6" fill="#FFF"/>
      <path d="M8.5 20.8h19c-.6 5.6-4.5 9.4-9.5 9.4s-8.9-3.8-9.5-9.4Z" fill="#2E9E5B"/>
      <path d="M10.1 20.8h15.8c-.6 4.2-3.7 7.1-7.9 7.1s-7.3-2.9-7.9-7.1Z" fill="#FF5C6C"/>
      <circle cx="15" cy="23.4" r="0.7" fill="#2B1414"/>
      <circle cx="18" cy="24.6" r="0.7" fill="#2B1414"/>
      <circle cx="21" cy="23.4" r="0.7" fill="#2B1414"/>
    `,
  },
  {
    code: '[害羞]',
    label: '害羞',
    group: 'daily',
    aliases: ['😳', '🥰'],
    face: true,
    svg: `
      <ellipse cx="10.8" cy="20.2" rx="3.8" ry="2.2" fill="#FF6B6B" opacity="0.7"/>
      <ellipse cx="25.2" cy="20.2" rx="3.8" ry="2.2" fill="#FF6B6B" opacity="0.7"/>
      <path d="M10.8 15.8c1.1-1.6 3-1.6 4.1 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/>
      <path d="M21.1 15.8c1.1-1.6 3-1.6 4.1 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/>
      <path d="M15.2 22.3c1.6 1.5 4 1.5 5.6 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/>
    `,
  },
  {
    code: '[崇拜]',
    label: '星星眼',
    group: 'daily',
    aliases: ['😍', '🤩', '🥳'],
    face: true,
    svg: `
      <path d="M12.6 11.4 13.7 14l2.8.3-2.1 1.8.6 2.7-2.4-1.4-2.4 1.4.6-2.7-2.1-1.8 2.8-.3Z" fill="#FF5964"/>
      <path d="M23.4 11.4 24.5 14l2.8.3-2.1 1.8.6 2.7-2.4-1.4-2.4 1.4.6-2.7-2.1-1.8 2.8-.3Z" fill="#FF5964"/>
      <path d="M12.8 21.5h10.4c0 3.7-2.3 5.9-5.2 5.9s-5.2-2.2-5.2-5.9Z" fill="#7A1C1C"/>
      <path d="M15.2 25.4c1.4-1.1 4.2-1.1 5.6 0-.8 1.2-1.8 1.8-2.8 1.8s-2-.6-2.8-1.8Z" fill="#FF7575"/>
    `,
  },

  // ==================== 情绪吐槽（开黑排雷高频） ====================
  {
    code: '[裂开]',
    label: '裂开',
    group: 'mood',
    aliases: ['🤯', '💀'],
    face: true,
    svg: `
      <circle cx="12.6" cy="15.8" r="1.7" fill="#4A2208"/>
      <circle cx="23.4" cy="15.8" r="1.7" fill="#4A2208"/>
      <path d="M13.5 23.8c2.6-.9 6.4-.9 9 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/>
      <path d="M18.2 3.8 16.5 10l2.8 4.2-2.6 5.1 2.4 4.8-1.8 8.1" stroke="#4A2208" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    `,
  },
  {
    code: '[流泪]',
    label: '流泪',
    group: 'mood',
    aliases: ['😭', '😢'],
    face: true,
    svg: `
      <path d="M10.4 13.4c1.4-.9 3-.8 4.4.3" stroke="#592B0B" stroke-width="2" stroke-linecap="round" fill="none"/>
      <path d="M25.6 13.4c-1.4-.9-3-.8-4.4.3" stroke="#592B0B" stroke-width="2" stroke-linecap="round" fill="none"/>
      <circle cx="12.8" cy="16.4" r="1.65" fill="#4A2208"/>
      <circle cx="23.2" cy="16.4" r="1.65" fill="#4A2208"/>
      <rect x="11.3" y="18.2" width="3" height="9.5" rx="1.5" fill="url(#tearGrad)" opacity="0.9"/>
      <rect x="21.7" y="18.2" width="3" height="9.5" rx="1.5" fill="url(#tearGrad)" opacity="0.9"/>
      <path d="M14.2 24.4c2.1-1.9 5.5-1.9 7.6 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/>
    `,
  },
  {
    code: '[惊讶]',
    label: '震惊',
    group: 'mood',
    aliases: ['😱', '😨', '👻'],
    face: true,
    svg: `
      <path d="M18 4.2a13.8 13.8 0 0 1 13.8 13.8H4.2A13.8 13.8 0 0 1 18 4.2Z" fill="url(#coldSweatGrad)" opacity="0.55"/>
      <ellipse cx="13" cy="15.2" rx="2.4" ry="2.9" fill="#FFF"/>
      <ellipse cx="23" cy="15.2" rx="2.4" ry="2.9" fill="#FFF"/>
      <circle cx="13" cy="15.6" r="1.35" fill="#3B1D08"/>
      <circle cx="23" cy="15.6" r="1.35" fill="#3B1D08"/>
      <ellipse cx="18" cy="24.2" rx="3.4" ry="4.3" fill="#7A1C1C"/>
      <path d="M27.8 10.5c1.5 2 2.2 4 1 5.2-1.1 1-2.8.1-2.8-1.8 0-1.1.7-2.2 1.8-3.4Z" fill="url(#tearGrad)"/>
    `,
  },
  {
    code: '[可怜]',
    label: '可怜',
    group: 'mood',
    aliases: ['🥺'],
    face: true,
    svg: `
      <path d="M10.2 12.6c1.4-1.2 3.2-1.4 4.8-.5" stroke="#592B0B" stroke-width="1.9" stroke-linecap="round" fill="none"/>
      <path d="M25.8 12.6c-1.4-1.2-3.2-1.4-4.8-.5" stroke="#592B0B" stroke-width="1.9" stroke-linecap="round" fill="none"/>
      <circle cx="13.2" cy="17.2" r="3.4" fill="#3B1D08"/>
      <circle cx="22.8" cy="17.2" r="3.4" fill="#3B1D08"/>
      <circle cx="12.1" cy="16" r="1.3" fill="#FFF"/>
      <circle cx="21.7" cy="16" r="1.3" fill="#FFF"/>
      <circle cx="14.3" cy="18.3" r="0.65" fill="#FFF"/>
      <circle cx="23.9" cy="18.3" r="0.65" fill="#FFF"/>
      <path d="M15.4 24.4c1.5-1.1 3.7-1.1 5.2 0" stroke="#592B0B" stroke-width="2" stroke-linecap="round" fill="none"/>
    `,
  },
  {
    code: '[酷]',
    label: '墨镜酷',
    group: 'mood',
    aliases: ['😎'],
    face: true,
    svg: `
      <path d="M6.4 14.2h23.2" stroke="#1F242D" stroke-width="2.2" stroke-linecap="round"/>
      <rect x="7.8" y="13.2" width="9" height="6.2" rx="2.6" fill="#1E232B"/>
      <rect x="19.2" y="13.2" width="9" height="6.2" rx="2.6" fill="#1E232B"/>
      <path d="M9.5 14.6h3.2" stroke="#FFF" stroke-width="1.2" stroke-linecap="round" opacity="0.65"/>
      <path d="M20.9 14.6h3.2" stroke="#FFF" stroke-width="1.2" stroke-linecap="round" opacity="0.65"/>
      <path d="M13.8 23.4c2.4 2.1 6.5 1.9 8.8-.4" stroke="#592B0B" stroke-width="2.2" stroke-linecap="round" fill="none"/>
    `,
  },
  {
    code: '[流汗]',
    label: '擦汗',
    group: 'mood',
    aliases: ['😓', '😰'],
    face: true,
    svg: `
      <path d="M10.5 16.4h4.4" stroke="#592B0B" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M21.1 16.4h4.4" stroke="#592B0B" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M14.2 23.6h7.6" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round"/>
      <path d="M27.2 9.6c1.8 2.4 2.6 4.7 1.1 6.1-1.2 1.1-3.3.1-3.3-2.1 0-1.3.9-2.6 2.2-4Z" fill="url(#tearGrad)"/>
    `,
  },
  {
    code: '[叹气]',
    label: '叹气',
    group: 'mood',
    aliases: ['😮‍💨', '😤', '😡'],
    face: true,
    svg: `
      <path d="M10.2 15.2c1.3 1.1 3 1.1 4.3 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/>
      <path d="M21.5 15.2c1.3 1.1 3 1.1 4.3 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/>
      <path d="M14.6 22.8c2-1.2 4.8-1.2 6.8 0" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/>
      <circle cx="25.5" cy="25.8" r="2.6" fill="#FFF" opacity="0.85"/>
      <circle cx="28.6" cy="27.2" r="1.9" fill="#FFF" opacity="0.75"/>
    `,
  },
  {
    code: '[致敬]',
    label: '收到致敬',
    group: 'mood',
    aliases: ['🫡'],
    face: true,
    svg: `
      <circle cx="13.2" cy="16.2" r="1.7" fill="#4A2208"/>
      <circle cx="22.4" cy="16.2" r="1.7" fill="#4A2208"/>
      <path d="M14.2 23.2c2.2 1.2 5.4 1.1 7.4-.3" stroke="#592B0B" stroke-width="2.1" stroke-linecap="round" fill="none"/>
      <path d="M6.2 13.4 15.8 9.8c1.3-.5 2.4.7 1.8 1.9l-1.5 2.7H7.2c-1.3 0-2-1-1-1Z" fill="#FFE08A" stroke="#D98A1C" stroke-width="1.2" stroke-linejoin="round"/>
    `,
  },

  // ==================== 点赞互动（苹果 iOS 柔光图标风格） ====================
  {
    code: '[强]',
    label: '点赞',
    group: 'social',
    aliases: ['👍', '💯'],
    face: false,
    svg: `
      <rect x="6" y="16.5" width="5.8" height="13" rx="2.4" fill="#3B82F6"/>
      <path d="M13.4 17.2 17.2 8.8c.7-1.6 2.8-1.8 3.6-.3.5.9.5 2.1.1 3.3l-.9 3h6.4c2 0 3.4 1.8 2.9 3.7l-1.9 7.8c-.4 1.6-1.8 2.7-3.5 2.7H15.2c-1 0-1.8-.8-1.8-1.8v-10Z" fill="url(#faceGrad)" stroke="#E08E1B" stroke-width="1.1"/>
    `,
  },
  {
    code: '[爱心]',
    label: '比心',
    group: 'social',
    aliases: ['❤️', '💖'],
    face: false,
    svg: `
      <path d="M18 30.2S5.4 22.6 5.4 13.4C5.4 9.2 8.7 6 12.7 6c2.4 0 4.3 1.2 5.3 2.9C19 7.2 20.9 6 23.3 6c4 0 7.3 3.2 7.3 7.4 0 9.2-12.6 16.8-12.6 16.8Z" fill="url(#heartGrad)"/>
      <ellipse cx="12.2" cy="11.2" rx="2.8" ry="1.5" transform="rotate(-28 12.2 11.2)" fill="#FFF" opacity="0.45"/>
    `,
  },
  {
    code: '[玫瑰]',
    label: '送花',
    group: 'social',
    aliases: ['🌹'],
    face: false,
    svg: `
      <path d="M18 19v12" stroke="#2EAD63" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M18 24.5c3.5-2.6 6.8-2.2 7.4.2-1.8 2.2-4.6 2.2-7.4-.2Z" fill="#37C471"/>
      <path d="M18 26.2c-3.5-2.4-6.5-2-7.1.3 1.8 2.1 4.4 2.1 7.1-.3Z" fill="#37C471"/>
      <path d="M11.5 12.2c0-4.2 3-7.2 6.5-7.2s6.5 3 6.5 7.2c0 4.5-3 7.6-6.5 7.6s-6.5-3.1-6.5-7.6Z" fill="url(#heartGrad)"/>
      <path d="M14 10.2c2.2 1.8 5.8 1.8 8 0" stroke="#FFE3E6" stroke-width="1.4" stroke-linecap="round" fill="none" opacity="0.7"/>
    `,
  },
  {
    code: '[抱拳]',
    label: '抱拳感谢',
    group: 'social',
    aliases: ['🙏', '🤝'],
    face: false,
    svg: `
      <ellipse cx="13.8" cy="19.5" rx="6.2" ry="7.4" fill="url(#faceGrad)" stroke="#D98A1C" stroke-width="1.15"/>
      <ellipse cx="22.2" cy="19.5" rx="6.2" ry="7.4" fill="#FFD970" stroke="#D98A1C" stroke-width="1.15"/>
      <path d="M19 14.5h4.2M19 17.8h4.8M19 21.1h4.5M19 24.2h3.6" stroke="#C87A14" stroke-width="1.4" stroke-linecap="round"/>
      <rect x="7.5" y="25.2" width="21" height="4.8" rx="2.4" fill="#34B378"/>
    `,
  },
  {
    code: '[庆祝]',
    label: '撒花庆祝',
    group: 'social',
    aliases: ['🎉', '✨', '🌟'],
    face: false,
    svg: `
      <path d="M7.2 28.8 13.6 12.4 23.6 22.4Z" fill="url(#faceGrad)" stroke="#E08E1B" stroke-width="1.1" stroke-linejoin="round"/>
      <circle cx="21.5" cy="9.5" r="2" fill="#FF5E7E"/>
      <circle cx="27.8" cy="14.5" r="1.8" fill="#38BDF8"/>
      <circle cx="16.2" cy="6.8" r="1.6" fill="#34D399"/>
      <path d="M24.2 7.2c1.8-1.4 3.8-1.2 5 .4" stroke="#A78BFA" stroke-width="2" stroke-linecap="round" fill="none"/>
    `,
  },
  {
    code: '[火]',
    label: '高能燃',
    group: 'social',
    aliases: ['🔥', '⚡', '🚀'],
    face: false,
    svg: `
      <path d="M18.6 4.6c1.6 4.2-.8 6.8-.8 9.2 0 1.7 1.4 2.8 2.8 2.1 1.3-.6 2-2 2.2-3.6 3.5 2.7 5.6 6.7 5.2 11.2-.5 5.1-4.8 8.7-10 8.7-5.5 0-9.8-4.1-9.8-9.6 0-5.2 3.4-8.8 6.4-11.6 1.7-1.6 3.3-3.7 4-6.4Z" fill="url(#flameGrad)"/>
      <path d="M18.2 18.4c1.6 2.1 3.6 4.3 3.4 7.3-.2 2.4-1.9 4.1-4 4.1s-3.9-1.7-3.9-4c0-2.6 2-4.8 4.5-7.4Z" fill="#FFF3B0"/>
    `,
  },
  {
    code: '[干杯]',
    label: '开黑干杯',
    group: 'social',
    aliases: ['🍻', '🍵', '☕'],
    face: false,
    svg: `
      <rect x="7.4" y="12.5" width="9.2" height="15.5" rx="2.6" transform="rotate(-7 12 20)" fill="url(#faceGrad)" stroke="#D98A1C" stroke-width="1.15"/>
      <rect x="19.4" y="12.5" width="9.2" height="15.5" rx="2.6" transform="rotate(7 24 20)" fill="url(#faceGrad)" stroke="#D98A1C" stroke-width="1.15"/>
      <path d="M7.6 12.2c0-2 1.8-3.4 3.6-2.9.8-1.4 2.8-1.5 3.7-.1 1.5-.3 2.8.9 2.6 2.5Z" fill="#FFF"/>
      <path d="M19.2 12.2c0-2 1.8-3.4 3.6-2.9.8-1.4 2.8-1.5 3.7-.1 1.5-.3 2.8.9 2.6 2.5Z" fill="#FFF"/>
    `,
  },
  {
    code: '[OK]',
    label: '稳妥OK',
    group: 'social',
    aliases: ['👌', '✅', '📌'],
    face: false,
    svg: `
      <circle cx="18" cy="18" r="13.2" fill="url(#emeraldGrad)"/>
      <path d="M12.2 18.4 16.3 22.5 24.4 13.8" stroke="#FFF" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    `,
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

// 额外常见老评论里的 Unicode Emoji 兜底去除或替换为干净柔光贴纸
const EXTRA_UNICODE_TO_CODE: Record<string, string> = {
  '🔦': '[机智]',
  '🔫': '[火]',
  '🚁': '[庆祝]',
  '💊': '[OK]',
  '🎮': '[酷]',
  '🧭': '[OK]',
  '😡': '[叹气]',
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

/** 清理标签前缀里遗留的生硬 Windows 系统 Emoji（如 "👻 恐怖氛围神作" -> "恐怖氛围神作"） */
export function stripRawWindowsEmojiPrefix(label: string): string {
  return label.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D]+\s*/u, '').trim() || label;
}
