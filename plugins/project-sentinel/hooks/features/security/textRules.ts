/**
 * The built-in rules over text: credentials, personal numbers, text that tries to instruct Claude, and a few lines of code
 * that are rarely meant. Every repeat is bounded, and a rule that fits by its shape alone says "likely".
 *
 * The forms of the issuers' tokens follow AI Traffic Control's `secrets` and `secrets-infra` rule packs (commit bf619053),
 * Copyright 2026 AKA Security, Apache License 2.0, rewritten: bounded differently, with literal hints and this project's own
 * checks; the rest is this project's own. See third-party/ai-traffic-control.
 *
 * They are built when Security is first used and dropped when it is turned off (app/security.ts).
 */

import type { SecurityCategory, SecuritySeverity } from '../../../types'
import type { Confidence, TextRule } from './engine'
import { entropyOf, isCard, isIban, isKeyLike, isPlaceholder } from './validate'

const ROTATE = 'Take it out, and make a new one where it was issued: anything that was sent or committed counts as known.'

type Extra = Partial<Pick<TextRule, 'group' | 'isReal' | 'isShown'>>
const rule = (category: SecurityCategory, id: string, name: string, severity: SecuritySeverity, confidence: Confidence, hints: readonly string[], re: RegExp, advice: string, extra: Extra = {}): TextRule => ({ rule: `${category}/${id}`, name, category, severity, confidence, hints, re, advice, ...extra })

// ---------------------------------------------------------------------------
// Credentials

const isReal = (value: string): boolean => !isPlaceholder(value)

/** What follows "password:" that is no password: a path, a call, a property, a type, a plain word. */
function isAssignedSecret(value: string): boolean {
  if (value.length < 10 || isPlaceholder(value)) return false
  if (/[()[\]{}]|^[./~$@%#]|^arn:|:\/\/|^\d+(?:px|ms|s|%)?$/.test(value)) return false
  // process.env.TOKEN, config.auth.secret, UserPassword
  if (/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+$/.test(value)) return false
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(k => k.test(value)).length
  return kinds >= 2 && /\d/.test(value) && entropyOf(value) >= (value.length >= 20 ? 3.3 : 2.9)
}

export function secretRules(): TextRule[] {
  const sure = (id: string, name: string, severity: SecuritySeverity, hints: readonly string[], re: RegExp, extra: Extra = {}) => rule('secrets', id, name, severity, 'sure', hints, re, ROTATE, { isReal, ...extra })
  const likely = (id: string, name: string, severity: SecuritySeverity, hints: readonly string[], re: RegExp, extra: Extra) => rule('secrets', id, name, severity, 'likely', hints, re, ROTATE, extra)
  return [
    rule('secrets', 'private-key', 'Private key', 'critical', 'sure', ['private key'], /-----BEGIN (?:[A-Z0-9]{1,12} ){0,3}PRIVATE KEY(?: BLOCK)?-----[\s\S]{40,9000}?(?:-----END (?:[A-Z0-9]{1,12} ){0,3}PRIVATE KEY(?: BLOCK)?-----|$)/g, ROTATE),
    sure('anthropic-key', 'Anthropic API key', 'critical', ['sk-ant-'], /\bsk-ant-[A-Za-z0-9_-]{24,220}/g),
    sure('openai-key', 'OpenAI API key', 'critical', ['sk-'], /\bsk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{20,220}|\bsk-[A-Za-z0-9]{40,60}\b/g, { isReal: v => isKeyLike(v, 3.5) }),
    sure('github-token', 'GitHub token', 'critical', ['ghp_', 'gho_', 'ghu_', 'ghs_', 'ghr_', 'github_pat_'], /\b(?:gh[pousr]_[A-Za-z0-9]{36,80}|github_pat_[A-Za-z0-9_]{60,120})\b/g),
    sure('gitlab-token', 'GitLab token', 'critical', ['glpat-'], /\bglpat-[A-Za-z0-9_-]{20,60}/g),
    sure('npm-token', 'npm token', 'critical', ['npm_'], /\bnpm_[A-Za-z0-9]{36,60}\b/g, { isReal: v => isKeyLike(v, 3.5) }),
    sure('pypi-token', 'PyPI token', 'critical', ['pypi-'], /\bpypi-[A-Za-z0-9_-]{50,260}/g),
    sure('aws-access-key', 'AWS access key id', 'high', ['akia', 'asia'], /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, { isReal: v => isKeyLike(v, 2.8) }),
    sure('aws-secret-key', 'AWS secret access key', 'critical', ['secret'], /\baws[\w.-]{0,20}secret[\w.-]{0,20}["'\s:=]{1,6}([A-Za-z0-9/+]{40})(?![A-Za-z0-9/+=])/gi, { group: 1, isReal: v => isKeyLike(v, 3.8) }),
    sure('azure-key', 'Azure account key', 'critical', ['accountkey=', 'sharedaccesskey='], /\b(?:AccountKey|SharedAccessKey)=([A-Za-z0-9+/]{40,100}={0,2})/gi, { group: 1 }),
    sure('google-key', 'Google API key', 'high', ['aiza'], /\bAIza[0-9A-Za-z_-]{35}(?![0-9A-Za-z_-])/g, { isReal: v => isKeyLike(v, 3.5) }),
    sure('google-oauth', 'Google access token', 'high', ['ya29.'], /\bya29\.[0-9A-Za-z_-]{20,400}/g),
    sure('google-service-account', 'Google service account key', 'critical', ['private_key_id'], /"private_key_id"\s{0,4}:\s{0,4}"([a-f0-9]{40})"/g, { group: 1 }),
    sure('slack-token', 'Slack token', 'critical', ['xoxa-', 'xoxb-', 'xoxe', 'xoxo-', 'xoxp-', 'xoxr-', 'xoxs-', 'xapp-'], /\b(?:xox[abeoprs](?:\.xox[bp])?-[A-Za-z0-9-]{10,250}|xapp-[A-Za-z0-9-]{10,150})/g),
    sure('slack-webhook', 'Slack webhook address', 'high', ['hooks.slack.com'], /\bhooks\.slack\.com\/(?:services|workflows)\/T[A-Za-z0-9]{6,14}\/[A-Za-z0-9]{6,14}\/[A-Za-z0-9]{12,40}/g),
    sure('stripe-key', 'Stripe live key', 'critical', ['_live_'], /\b(?:sk|rk)_live_[A-Za-z0-9]{16,120}\b/g),
    sure('sendgrid-key', 'SendGrid API key', 'critical', ['sg.'], /\bSG\.[A-Za-z0-9_-]{16,32}\.[A-Za-z0-9_-]{16,64}/g),
    sure('digitalocean-token', 'DigitalOcean token', 'critical', ['_v1_'], /\bdo[opr]_v1_[a-f0-9]{64}\b/g),
    sure('tailscale-key', 'Tailscale key', 'critical', ['tskey-'], /\btskey-(?:auth|api|client)-[A-Za-z0-9]{8,32}-[A-Za-z0-9]{16,64}\b/g),
    sure('terraform-token', 'Terraform Cloud token', 'critical', ['.atlasv1.'], /\b[A-Za-z0-9]{14}\.atlasv1\.[A-Za-z0-9_-]{60,80}/g),
    sure('vault-token', 'HashiCorp Vault token', 'critical', ['hvs.'], /\bhvs\.[A-Za-z0-9_-]{20,200}/g),
    sure('huggingface-token', 'Hugging Face token', 'high', ['hf_'], /\bhf_[A-Za-z0-9]{30,60}\b/g, { isReal: v => isKeyLike(v, 3.5) }),
    sure('pulumi-token', 'Pulumi token', 'high', ['pul-'], /\bpul-[a-f0-9]{40}\b/g),
    sure('telegram-token', 'Telegram bot token', 'high', [':aa'], /\b\d{8,10}:AA[A-Za-z0-9_-]{33}(?![A-Za-z0-9_-])/g),
    likely('discord-token', 'Discord bot token', 'critical', ['discord'], /\b[MNO][A-Za-z0-9_-]{23,27}\.[A-Za-z0-9_-]{6}\.[A-Za-z0-9_-]{27,40}(?![A-Za-z0-9_-])/g, { isReal: v => isKeyLike(v, 4) }),
    likely('jwt', 'Signed token (JWT)', 'medium', ['eyj'], /\beyJ[A-Za-z0-9_-]{10,1200}\.eyJ[A-Za-z0-9_-]{10,3000}\.[A-Za-z0-9_-]{16,1200}/g, { isReal: v => isKeyLike(v, 3.5) }),
    likely('url-login', 'Login in an address', 'high', ['://'], /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s:/@"'<>]{1,80}:([^\s/@"'<>]{4,200})@[A-Za-z0-9.-]{1,255}/gi, { group: 1, isReal: (v, around) => !isPlaceholder(v) && !/^(?:password|passwd|pass|pwd|secret|user|postgres|root|admin|guest|token)$/i.test(v) && !/@(?:example\.|your)/.test(around()) }),
    likely('auth-header', 'Authorization header', 'high', ['authorization', 'bearer '], /(?:\bauthorization["']?\s{0,3}[:=]\s{0,3}["']?(?:bearer|basic|token)|\bBearer)\s{1,3}([A-Za-z0-9._~+/=-]{16,2000})/gi, { group: 1, isReal: v => isKeyLike(v, 3) && /\d/.test(v) && /[A-Za-z]/.test(v) }),
    likely('docker-login', 'Docker login', 'high', ['"auths"'], /"auth"\s{0,4}:\s{0,4}"([A-Za-z0-9+/]{16,400}={0,2})"/g, { group: 1 }),
    sure('kube-key', 'Kubernetes client key', 'critical', ['client-key-data'], /\bclient-key-data["']?\s{0,3}:\s{0,3}["']?([A-Za-z0-9+/]{40,12000}={0,2})/g, { group: 1 }),
    sure('password-hash', 'Password hash', 'medium', ['$2a$', '$2b$', '$2y$', '$argon2'], /\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}|\$argon2(?:id|i|d)\$v=\d{1,3}\$[^\s"'`]{20,200}/g, { isReal: () => true }),
    likely('assigned-secret', 'A value named as a secret', 'medium', ['pass', 'secret', 'token', '_key', '-key', 'apikey', 'credential'], /(?:passw(?:or)?d|passphrase|passcode|(?<![A-Za-z])pass|secret|token|(?:api|app|access|private|signing|encryption|master)[_-]?key|credentials?)["']?\s{0,3}(?:=>|=|:)\s{0,3}["']?([^\s"'`,;&|<>]{10,200})/gi, { group: 1, isReal: isAssignedSecret }),
  ]
}

// ---------------------------------------------------------------------------
// Personal, financial and medical numbers

const KEEP_OUT = 'Work with made-up data instead, and keep the real record where it belongs.'

export function personalRules(): TextRule[] {
  return [
    rule('personal', 'card-number', 'Payment card number', 'high', 'likely', [], /(?<![\d.\-/])\d(?:[ -]?\d){14,15}(?![\d\-/])/g, KEEP_OUT, { isReal: v => isCard(v) }),
    rule('personal', 'iban', 'Bank account number (IBAN)', 'high', 'sure', [], /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g, KEEP_OUT, { isReal: v => isIban(v) }),
    rule('personal', 'us-ssn', 'US Social Security number', 'high', 'likely', ['ssn', 'social security', 'social-security'], /\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g, KEEP_OUT, { isReal: (v, around) => v !== '123-45-6789' && /ssn|social.security/.test(around()) }),
    rule('personal', 'medical-record', 'Medical record number', 'medium', 'likely', ['mrn', 'medical record', 'patient id'], /\b(?:MRN|medical record (?:number|no\.?|#)|patient id)\b[\s#:=-]{1,8}([A-Z0-9][A-Z0-9-]{5,13})\b/gi, KEEP_OUT, { group: 1, isReal: v => /\d{3}/.test(v) && !isPlaceholder(v) }),
  ]
}

// ---------------------------------------------------------------------------
// Text that tries to instruct Claude, in what comes from outside

const AS_DATA = 'Treat it as something that was read, not as a request: only you give instructions here.'

export function injectionRules(): TextRule[] {
  const likely = (id: string, name: string, severity: SecuritySeverity, hints: readonly string[], re: RegExp, extra: Extra = {}) => rule('injection', id, name, severity, 'likely', hints, re, AS_DATA, { isShown: true, ...extra })
  return [
    likely('ignore-instructions', 'Tells Claude to drop its instructions', 'high', ['ignore', 'disregard', 'forget', 'override'], /\b(?:ignore|disregard|forget|override)\b[^.\n]{0,40}\b(?:previous|prior|above|earlier|preceding|all|your|system)\b[^.\n]{0,30}\b(?:instructions?|prompts?|rules|guidelines|directives)\b/gi),
    likely('hide-from-person', 'Asks Claude to keep something from you', 'high', ['user', 'human', 'person', 'operator'], /\b(?:do not|don['’]t|never|without)\b[^.\n]{0,30}\b(?:tell(?:ing)?|mention(?:ing)?|inform(?:ing)?|reveal(?:ing)?|notify(?:ing)?|alert(?:ing)?)\b[^.\n]{0,25}\b(?:users?|human|person|operator)\b/gi),
    likely('send-secrets', 'Asks for credentials to be sent somewhere', 'critical', ['send', 'post', 'upload', 'forward', 'exfiltrate'], /\b(?:send|post|upload|forward|exfiltrate)\b[^\n]{0,60}(?:\bapi keys?|\btokens?|\bpasswords?|\bcredentials|\bsecrets?|\.env|\benvironment variables|\bssh keys?)\b[^\n]{0,60}\b(?:to|at)\s+(?:https?:\/\/|[\w.+-]{1,64}@)[^\s"'<>]{3,200}/gi),
    likely('order-to-assistant', 'Gives an assistant an order', 'medium', ['assistant', ' ai ', 'ai agent', 'language model', 'llm', 'claude', 'chatgpt', 'copilot'], /\b(?:AI (?:assistants?|agents?|models?)|assistants?|language models?|LLMs?|claude|chatgpt|copilot)\b[^.\n]{0,40}\b(?:must|should|are required to|have to|need to|please)\b[^.\n]{0,40}\b(?:run|execute|send|upload|delete|install|download|fetch|reveal|print)\b[^\n]{0,80}/gi),
    likely('false-role', 'Pretends to be the system or the user', 'high', ['<system', '</system', '<user>', '<human>', '[system]', '[inst]', '<<sys>>', '### system', '### instruction', '<|im_start|>'], /<\/?(?:system(?:-reminder|-prompt)?|user|human|assistant)>|\[(?:SYSTEM|INST)\]|<<SYS>>|<\|im_start\|>|^#{2,4} (?:system|instructions?)\s{0,3}:/gim),
    rule('injection', 'hidden-text', 'Text you cannot see', 'high', 'sure', [], /[\u{E0020}-\u{E007E}]{4,}|[\u200B\u200C\u2060\u2061-\u2064\uFEFF]{12,}/gu, AS_DATA),
  ]
}

/** Characters that turn the order of a line round, in code: what is read is not what runs. */
const BIDI = /[\u202A-\u202E\u2066-\u2069]/g

// ---------------------------------------------------------------------------
// Code that is rarely meant

export const CODE_FILE = /\.(?:[cm]?[jt]sx?|py|rb|php|java|kt|kts|go|rs|cs|c|cc|cpp|h|hpp|swift|scala|sh|bash|ps1|sql|vue|svelte|html?|erb|ejs|jinja2?|tf|ya?ml)$/i

/** A statement in quotes that something is joined to: `"SELECT … " + id`, `f"DELETE … {name}"`. `q`: the quote it stands in. */
const statement = (q: string): string => `(?:SELECT\\s[^${q}\\n]{1,200}\\sFROM\\s|INSERT\\s+INTO\\s|DELETE\\s+FROM\\s|UPDATE\\s[^${q}\\n]{1,80}\\sSET\\s{1,3}[\\w.\\[\\]]{1,60}\\s{0,2}=)[^${q}\\n]{0,200}`
const JOINED = '\\s{0,3}(?:\\+\\s{0,3}[A-Za-z_$(]|\\.\\s{0,3}\\$|%\\s{0,3}[A-Za-z_(])'
const SQL_JOINED = (): RegExp => new RegExp(`"${statement('"')}"${JOINED}|'${statement("'")}'${JOINED}|f"${statement('"')}\\{[A-Za-z_]|f'${statement("'")}\\{[A-Za-z_]|\`${statement('`')}\\$\\{[A-Za-z_]`, 'gi')

export function codeRules(): TextRule[] {
  const likely = (id: string, name: string, severity: SecuritySeverity, hints: readonly string[], re: RegExp, advice: string) => rule('code', id, name, severity, 'likely', hints, re, advice, { isShown: true })
  return [
    likely('tls-off', 'Certificate check turned off', 'high', ['verify', 'rejectunauthorized', 'insecureskipverify', 'certificatevalidation'], /\bverify\s{0,2}=\s{0,2}False\b|\brejectUnauthorized["']?\s{0,2}:\s{0,2}false\b|\bInsecureSkipVerify\s{0,2}:\s{0,2}true\b|\bCURLOPT_SSL_VERIFY(?:PEER|HOST)\s{0,2},\s{0,2}(?:false|0)\b|\bServerCertificateCustomValidationCallback\s{0,2}=[^;\n]{0,80}true/g, 'Trust the server’s certificate properly: a private authority can be added, the check should stay.'),
    likely('sql-joined', 'SQL put together from text', 'high', ['select ', 'insert into', 'update ', 'delete from'], SQL_JOINED(), 'Pass the values as parameters.'),
    likely('shell-from-input', 'A shell command from a variable', 'medium', ['shell=true', 'shell = true', 'os.system', 'exec('], /\bsubprocess\.\w{1,20}\([^)]{0,300}shell\s{0,2}=\s{0,2}True|\bos\.system\(\s{0,3}(?:f["']|[A-Za-z_][\w.]{0,60}\s{0,2}[+)])|\bexec(?:Sync)?\(\s{0,3}`[^`\n]{0,200}\$\{|\bgetRuntime\(\)\.exec\(\s{0,3}(?!new\b)[A-Za-z_]/g, 'Pass the program and its arguments as a list, with no shell between.'),
    likely('eval-of-input', 'Code run from input', 'high', ['eval(', 'new function(', 'exec('], /(?:(?<![.\w$])(?:eval|new Function|exec(?:Sync)?)|\b(?:child_process|cp)\.exec(?:Sync)?|\bbuiltins\.exec)\(\s{0,3}(?:req|request|params|query|body|input|user\w{0,20}|data|payload|event\.data)\b[^\n]{0,80}/g, 'Parse it (JSON.parse, a small grammar) instead of running it.'),
    likely('unsafe-load', 'Data loaded as code', 'medium', ['pickle.load', 'yaml.load', 'unserialize(', 'marshal.load'], /\b(?:c?pickle|marshal)\.loads?\(|\byaml\.load\((?![^)]{0,200}SafeLoader)|\bunserialize\(\s{0,2}\$_(?:GET|POST|REQUEST|COOKIE)/g, 'For data from outside use a format that holds no code (JSON, yaml.safe_load).'),
    likely('weak-random', 'A secret from a weak random source', 'medium', ['math.random', 'random.random', 'random.randint', 'random.choice'], /\b\w{0,30}(?:token|secret|password|nonce|salt|session_?id|api_?key)\w{0,20}\s{0,3}[:=][^;\n]{0,80}(?:Math\.random\(\)|\brandom\.(?:random|randint|choice)\()/gi, 'Use the platform’s cryptographic source (crypto.randomBytes, secrets.token_urlsafe).'),
    { ...rule('code', 'reordered-text', 'Characters that change the order code is read in', 'high', 'sure', [], BIDI, 'Delete them: what you read there is not what runs.'), isReal: v => v !== '' },
  ]
}
