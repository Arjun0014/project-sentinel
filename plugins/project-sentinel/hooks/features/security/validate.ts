/**
 * What tells a real secret or number from something that only has its shape.
 *
 * `entropyOf` and `isLuhn` are adapted from AI Traffic Control (packages/detections/src/validators, commit bf619053),
 * Copyright 2026 AKA Security, Apache License 2.0; rewritten to this project's style. See third-party/ai-traffic-control.
 */

/** Shannon entropy in bits per character: random keys stand near 4 and more, words near 3. */
export function entropyOf(text: string): number {
  if (text === '') return 0
  const seen = new Map<string, number>()
  for (const ch of text) seen.set(ch, (seen.get(ch) ?? 0) + 1)
  let bits = 0
  for (const n of seen.values()) bits -= (n / text.length) * Math.log2(n / text.length)
  return bits
}

/** The check digit of a payment card's number. */
export function isLuhn(text: string): boolean {
  const digits = text.replace(/\D/g, '')
  if (digits.length < 13) return false
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i])
    if (i % 2 === 1) d = d * 2 > 9 ? d * 2 - 9 : d * 2
    sum += d
  }
  return sum % 10 === 0
}

/** Numbers the card networks and payment providers publish for testing. */
const TEST_CARDS = new Set(['4242424242424242', '4111111111111111', '4012888888881881', '4000056655665556', '5555555555554444', '5105105105105100', '2223003122003222', '378282246310005', '371449635398431', '6011111111111117', '6011000990139424'])

/** A card's number: a network's first digits and length, the check digit, and not one published for testing. */
export function isCard(text: string): boolean {
  const d = text.replace(/\D/g, '')
  const isNetwork = (d.length === 16 && /^(?:4|5[1-5]|2[2-7]|6(?:011|5))/.test(d)) || (d.length === 15 && /^3[47]/.test(d))
  return isNetwork && !TEST_CARDS.has(d) && new Set(d).size > 3 && isLuhn(d)
}

const IBAN_LENGTH: Record<string, number> = { AT: 20, BE: 16, BG: 22, CH: 21, CY: 28, CZ: 24, DE: 22, DK: 18, EE: 20, ES: 24, FI: 18, FR: 27, GB: 22, GR: 27, HR: 21, HU: 28, IE: 22, IS: 26, IT: 27, LI: 21, LT: 20, LU: 20, LV: 21, MT: 31, NL: 18, NO: 15, PL: 28, PT: 25, RO: 24, SE: 24, SI: 19, SK: 24, TR: 26, AE: 23, SA: 24, IL: 23 }

/** A bank account number (ISO 13616): the country's length, and the remainder of 97. */
export function isIban(text: string): boolean {
  const s = text.replace(/\s/g, '')
  if (IBAN_LENGTH[s.slice(0, 2)] !== s.length) return false
  let rest = 0
  for (const ch of s.slice(4) + s.slice(0, 4)) for (const d of /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch) rest = (rest * 10 + Number(d)) % 97
  return rest === 1
}

const PLACEHOLDER = /example|sample|dummy|placeholder|change[_-]?me|your[_-]|(?:^|[_-])(?:my|the)[_-]|xxx|\.\.\.|\*\*\*|••|<|>|\$\{|\{\{|\$\(|%[a-z_]+%|redact|insert|replace|todo|fake|(?:^|[_-])test(?:[_-]|$)|not[_-]?(?:a[_-])?real|abcdef|123456789|deadbeef/i

/** A value written to stand for one ("your-key-here", "sk-xxxx", "${TOKEN}"): never a finding. */
export const isPlaceholder = (value: string): boolean => PLACEHOLDER.test(value) || /(.)\1{5,}/.test(value)

/** Random enough to be a key, and no placeholder. */
export const isKeyLike = (value: string, bits = 3.2): boolean => !isPlaceholder(value) && entropyOf(value) >= bits
