/**
 * The mask over anything shown or kept that Claude or a program wrote: a command line, a log's last lines, a service's
 * arguments. What looks like a credential is cut to its first few characters. It is always on, whatever Security is set
 * to, and makes no claim beyond that: a secret in a form it does not know passes.
 *
 * Every pattern is a plain run of characters with a bounded length, so no text can make one slow.
 */

/** What stands in for the part taken out. */
export const MASK = '••••'

/** "sk-ant-api03-Ab…" → "sk-a••••": enough to tell one key from another, useless as a key. */
export const masked = (value: string): string => `${value.slice(0, Math.min(4, Math.floor(value.length / 4)))}${MASK}`

/** Tokens whose form names their issuer. */
const ISSUED: readonly RegExp[] = [
  /\bsk-(?:ant-|proj-|or-)?[A-Za-z0-9_-]{16,200}/g,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,80}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,120}\b/g,
  /\bglpat-[A-Za-z0-9_-]{16,60}\b/g,
  /\bxox[abeoprs]-[A-Za-z0-9-]{10,200}/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,45}/g,
  /\bya29\.[0-9A-Za-z_-]{20,400}/g,
  /\bnpm_[A-Za-z0-9]{30,60}\b/g,
  /\bhf_[A-Za-z0-9]{20,60}\b/g,
  /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{10,120}\b/g,
  /\bSG\.[A-Za-z0-9_-]{16,32}\.[A-Za-z0-9_-]{16,64}/g,
  /\beyJ[A-Za-z0-9_-]{8,2000}\.[A-Za-z0-9_-]{8,4000}\.[A-Za-z0-9_-]{4,1000}/g,
]

const PRIVATE_KEY = /-----BEGIN [A-Z ]{0,40}PRIVATE KEY-----[\s\S]{0,8000}?(?:-----END [A-Z ]{0,40}PRIVATE KEY-----|$)/g
/** `https://user:password@host` */
const URL_LOGIN = /(\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s:/@]{0,80}:)([^\s/@]{1,200})(@)/gi
/** `Authorization: Bearer …`, `Bearer …` */
const BEARER = /(\b(?:bearer|basic)\s+)([A-Za-z0-9._~+/=-]{12,2000})/gi
/** `API_KEY=…`, `"password": "…"`, `--token …`, `client-secret: …` */
const NAMED =
  /((?:\b|_|-)(?:pass(?:word|wd|phrase)?|pwd|secret|token|api[_-]?key|access[_-]?key|auth[_-]?key|client[_-]?secret|private[_-]?key|credentials?)["']?(?:\s{0,3}[=:]\s{0,3}|\s{1,3}))(["']?)([^\s"'`,;&|)}\]]{6,400})/gi

/** Words that follow such a name without being its value ("token limit", "password prompt", "secret scanning"). */
const NOT_A_VALUE = /^(?:[a-z]+|[a-z]+[.:]|\$\{?[A-Za-z_]\w*\}?|%[A-Za-z_]\w*%|<[^>]{0,40}>|\*+|\.{3,}|true|false|null|undefined|none)$/

/** The text with everything that looks like a credential cut. The same text when there is nothing to cut. */
export function maskSecrets(text: string): string {
  if (text.length < 8) return text
  let out = text.replace(PRIVATE_KEY, `-----BEGIN PRIVATE KEY----- ${MASK}`)
  for (const re of ISSUED) out = out.replace(re, v => masked(v))
  out = out.replace(URL_LOGIN, (_all, head: string, _secret: string, tail: string) => `${head}${MASK}${tail}`)
  out = out.replace(BEARER, (_all, head: string, secret: string) => `${head}${masked(secret)}`)
  return out.replace(NAMED, (all: string, head: string, quote: string, value: string) => (NOT_A_VALUE.test(value) || value.includes(MASK) ? all : `${head}${quote}${masked(value)}`))
}
