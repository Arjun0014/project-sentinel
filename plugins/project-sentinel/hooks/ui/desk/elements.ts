/**
 * The element table as Claude Code 2.1.337 and later take it, for the parts only such an engine draws (`isGlass`).
 *
 * The declarations laid beside the plugin may be an older engine's, which know no named spacing, text sizes or fields of
 * several lines. These name what is used here and nothing else; the engine itself refuses a drawing with a prop it does
 * not know, and the tests draw every page on it.
 */

import type { BoxProps, ElementConstructor, InputProps, TextProps } from 'claude-code'

import type { Kit, Ui } from '../kit'

type Space = number | 'xs' | 'sm' | 'md' | 'lg' | 'xl'
type Spacing = 'gap' | 'columnGap' | 'rowGap' | 'marginTop' | 'marginBottom' | 'marginLeft' | 'marginRight' | 'paddingX' | 'paddingY' | 'paddingTop' | 'paddingBottom' | 'paddingLeft' | 'paddingRight'

export type GlassBoxProps = Omit<BoxProps, Spacing> & { [K in Spacing]?: Space }
export type GlassTextProps = TextProps & { size?: 'caption' | 'footnote' | 'body' | 'heading' | 'title'; weight?: 'regular' | 'medium' | 'semibold' | 'bold'; tabular?: boolean; maxLines?: number }
export type GlassInputProps = InputProps & { rows?: number }

export type GlassUi = Omit<Ui, 'Box' | 'Text' | 'Input'> & {
  Box: ElementConstructor<GlassBoxProps>
  Text: ElementConstructor<GlassTextProps>
  Input?: ElementConstructor<GlassInputProps>
}

export const glassUi = (kit: Kit): GlassUi => kit.ui as unknown as GlassUi
