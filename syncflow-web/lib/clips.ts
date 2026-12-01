/**
 * The scene films of the site (public/media/clips), by scene name. Since 01.12.2026 (docs/adr/0041: no word inside any medium) the only film is the
 * architecture monolith: a three.js render of an obsidian slab on the page's ground (the owner's delivery, docs/media-sources.md) with no word in any
 * frame. The three concept-site recordings (estate-5, clinic-5, law-5 and their portrait -m-5 versions) carried the fictional firms' own headlines,
 * menus and domains in their pixels, so they could not change with the page's language: they were deleted with their files and answer 404 under
 * their names (/media is cached for a week, so a name is never reused). Every word is set in HTML; the sector cards and the breakdowns show the D3
 * photographs with CSS motion instead (components/sections/Showcase.tsx, BreakdownView.tsx). Nothing in the browser imports Remotion or three.js;
 * this module only maps a scene name to its file name.
 */
export const SCENE_NAMES = ['monolith'] as const;
export type SceneName = (typeof SCENE_NAMES)[number];

export const CLIP_FILE: Record<SceneName, string> = { monolith: 'monolith-5' };

export type ClipExt = 'mp4' | 'webm' | 'webp';

/** The address of one file of a scene: `/media/clips/<file>.<ext>`. */
export const clipSrc = (name: SceneName, ext: ClipExt): string => `/media/clips/${CLIP_FILE[name]}.${ext}`;
