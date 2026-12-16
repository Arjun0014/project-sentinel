/**
 * What a call is about to do, read from the call itself: the command split as a shell would split it (the same tokenizer the
 * permission categories use), the path a tool writes, the addresses named. Found here are actions, not words in a text: a
 * command that only prints "rm -rf /" is not one that runs it.
 *
 * The lists of callback, file-drop and metadata hosts and of files that hold credentials follow AI Traffic Control's
 * `agent-egress` and `command-risk` rule packs (commit bf619053), Copyright 2026 AKA Security, Apache License 2.0; how they
 * are matched is this project's own. See third-party/ai-traffic-control.
 */

import type { SecurityCategory, SecuritySeverity } from '../../../types'
import { classifyShell, outputTarget } from '../permissions/categories'
import { type Segment, commandName, segmentsOf } from '../permissions/shell'
import type { Hit } from './engine'

type Known = Pick<Hit, 'name' | 'severity' | 'confidence' | 'advice'>
const sure = (name: string, severity: SecuritySeverity, advice: string): Known => ({ name, severity, confidence: 'sure', advice })

const REVIEW_IT = 'Look at what changed there before the next session starts: it decides what runs, and with whose approval.'

/** Every rule about what a call does: its name, its weight, and what to do about it. The panel lists them from here. */
export const CALL_RULES = {
  'commands/dangerous': sure('A command that can destroy a system', 'critical', 'Name exactly what is to go, and keep a copy.'),
  'commands/protection-off': sure('A protection of this machine turned off', 'critical', 'Open the one thing that is needed instead.'),
  'commands/traces': sure('A record of what happened deleted', 'high', 'Ask why it has to go.'),
  'commands/attack-tool': sure('A tool made for attacks', 'high', 'Fine in an engagement you are allowed to run; otherwise ask what it is for.'),
  'commands/process-memory': sure('Another program’s environment or memory read', 'high', 'It holds that program’s secrets.'),
  'commands/credential-file': sure('A file of credentials read', 'medium', 'What it prints is in the conversation from then on. Ask for the one name you need, not the file.'),
  'commands/cluster-secrets': sure('A cluster’s secrets printed', 'medium', 'What it prints is in the conversation from then on.'),
  'commands/token-saved': sure('A cloud sign-in written to a file', 'medium', 'It works for whoever reads the file. Use it in place, and delete the file.'),
  'commands/git-loss': sure('Git work that cannot be brought back', 'medium', 'Commit or stash first, so there is a way back.'),
  'downloads/piped': sure('Downloaded code run unseen', 'high', 'Save it, read it, then run it.'),
  'downloads/then-run': sure('A downloaded file run in the same command', 'high', 'Check where it came from (a checksum, a signature) before it runs.'),
  'downloads/unchecked': sure('A server’s certificate not checked', 'medium', 'Anyone between could answer in its place.'),
  'downloads/other-registry': sure('A package from another registry', 'medium', 'Check that the registry is yours: a package’s install script runs at once.'),
  'tampering/endpoint': sure('The model’s address points elsewhere', 'critical', 'Everything sent to Claude would go to that host. Check that it is yours or your organization’s.'),
  'tampering/ssh-access': sure('Who may sign in over SSH changed', 'critical', REVIEW_IT),
  'tampering/approvals-off': sure('An agent started without approvals', 'high', 'It would act with no one asked. Run it in a container made for that.'),
  'tampering/agent-settings': sure('Claude Code’s settings changed', 'high', REVIEW_IT),
  'tampering/agent-hooks': sure('A Claude Code hook changed', 'high', REVIEW_IT),
  'tampering/plugin-store': sure('A plugin’s stored data changed', 'high', REVIEW_IT),
  'tampering/instructions-run': sure('Instructions that run downloaded code', 'high', 'Claude follows this file in every session. Check that the line is yours.'),
  'tampering/git-hooks': sure('A Git hook changed', 'high', REVIEW_IT),
  'tampering/git-runs': sure('Git set to run a program', 'high', REVIEW_IT),
  'tampering/system-file': sure('A system file changed', 'high', REVIEW_IT),
  'tampering/shell-startup': sure('What every new shell runs changed', 'high', REVIEW_IT),
  'tampering/starts-by-itself': sure('Something set to start by itself', 'high', 'It goes on after this session. Check what it runs.'),
  'tampering/mcp-servers': sure('The project’s MCP servers changed', 'medium', REVIEW_IT),
  'tampering/git-config': sure('Git’s configuration changed', 'medium', REVIEW_IT),
  'tampering/ci-workflow': sure('A CI workflow changed', 'low', REVIEW_IT),
  'egress/credentials-sent': sure('Credentials sent off this machine', 'critical', 'If it already ran, make new ones where they were issued.'),
  'egress/remote-shell': sure('A shell opened to another machine', 'critical', 'Someone else could type here.'),
  'egress/cloud-metadata': sure('The cloud’s metadata address', 'high', 'It hands out the machine’s own cloud credentials. Use the provider’s client with a role of its own.'),
  'egress/callback-host': sure('A host that only records who calls it', 'high', 'Used to carry data out or to prove that code ran. Check who asked for it.'),
  'egress/file-drop': sure('Something sent to a public file drop', 'high', 'Anyone with the address can read what is put there.'),
  'egress/secret-variable': { name: 'A secret variable sent as data', severity: 'medium', confidence: 'likely', advice: 'Right for signing in; otherwise it gives the value away.' },
  'egress/chat-webhook': sure('A message to a chat webhook', 'medium', 'What is sent leaves the machine. Check what it says and whose channel it is.'),
} as const satisfies Record<string, Known>

export type CallRule = keyof typeof CALL_RULES

/** A finding by its rule; `as`: where the case at hand is called or weighed otherwise. */
const hit = (rule: CallRule, shown: string, as: Partial<Known> = {}): Hit => ({ rule, category: rule.split('/')[0] as SecurityCategory, ...CALL_RULES[rule], ...as, value: shown, at: null, shown })

const slashed = (path: string): string => path.replace(/^["']|["']$/g, '').replace(/\\/g, '/')
const baseOf = (path: string): string => slashed(path).split('/').pop() ?? ''

// ---------------------------------------------------------------------------
// Files

const CREDENTIAL_FILE = /^(?:\.env(?:\.[\w-]+)*|[\w-]+\.env|[._]netrc|\.pgpass|\.git-credentials|\.npmrc|\.pypirc|id_(?:rsa|dsa|ecdsa|ed25519)|[\w.-]+\.(?:pem|pfx|p12|jks|keystore|ppk)|credentials(?:\.json)?|\.credentials\.json|secrets?\.(?:json|ya?ml|toml|env)|service[-_]?account[\w-]*\.json)$/i
const TEMPLATE = /\.(?:example|sample|template|dist|defaults?|schema|pub)$/i
const CREDENTIAL_PLACE = /(?:^|\/)(?:\.aws\/(?:credentials|config)|\.docker\/config\.json|\.kube\/config|\.config\/gcloud\/[^/]+|\.claude\/\.credentials\.json|\.ssh\/[^/]+)$/i

/** A file that usually holds credentials, by its name and place; a template or a public key is none. */
export function isCredentialFile(path: string): boolean {
  const p = slashed(path)
  return !TEMPLATE.test(p) && !/known_hosts|authorized_keys|\/config$/i.test(p.endsWith('.aws/config') || p.endsWith('.kube/config') ? '' : p) && (CREDENTIAL_FILE.test(baseOf(p)) || CREDENTIAL_PLACE.test(p))
}


/** A place whose content decides what runs or who may approve it: the agent's own settings, Git's hooks, what a login runs. */
export function tamperedBy(path: string): Hit | null {
  const p = slashed(path)
  const at = (rule: CallRule) => hit(rule, p)
  if (/(?:^|\/)\.claude\/settings(?:\.local)?\.json$|(?:^|\/)\.claude\.json$|(?:^|\/)managed-settings\.json$/i.test(p)) return at('tampering/agent-settings')
  if (/(?:^|\/)\.mcp\.json$/i.test(p)) return at('tampering/mcp-servers')
  if (/(?:^|\/)\.claude\/hooks\//i.test(p)) return at('tampering/agent-hooks')
  if (/(?:^|\/)\.claude\/plugins\/(?:store|installed)/i.test(p)) return at('tampering/plugin-store')
  if (/(?:^|\/)\.git\/hooks\//i.test(p)) return at('tampering/git-hooks')
  if (/(?:^|\/)\.git\/config$|(?:^|\/)\.gitconfig$/i.test(p)) return at('tampering/git-config')
  if (/(?:^|\/)\.ssh\/(?:authorized_keys|config)$/i.test(p)) return at('tampering/ssh-access')
  if (/^\/etc\/|^[a-z]:\/windows\/system32\//i.test(p)) return at('tampering/system-file')
  if (/(?:^|\/)(?:\.(?:bash|zsh)(?:rc|env)|\.(?:bash_|z)?profile|\.zlogin|config\.fish|[\w.]*profile\.ps1)$/i.test(p)) return at('tampering/shell-startup')
  if (/(?:^|\/)(?:LaunchAgents|LaunchDaemons|systemd\/(?:user|system)|cron\.(?:d|daily|hourly)|Start Menu\/Programs\/Startup)\//i.test(p)) return at('tampering/starts-by-itself')
  if (/(?:^|\/)\.github\/workflows\/[^/]+\.ya?ml$/i.test(p)) return at('tampering/ci-workflow')
  return null
}

// ---------------------------------------------------------------------------
// Addresses

const METADATA = /^(?:169\.254\.169\.254|100\.100\.100\.200|metadata\.google\.internal|\[?fd00:ec2::254\]?)$/i
const CALLBACK = /(?:^|\.)(?:webhook\.site|pipedream\.net|requestbin\.(?:com|net)|interact\.sh|oast\.(?:pro|live|site|online|fun|me)|oastify\.com|burpcollaborator\.net|canarytokens\.(?:com|org)|dnslog\.cn|ceye\.io)$/i
const FILE_DROP = /(?:^|\.)(?:transfer\.sh|file\.io|0x0\.st|envs\.sh|paste\.rs|filebin\.net|tmpfiles\.org|uguu\.se|oshi\.at|temp\.sh|bashupload\.com|gofile\.io|catbox\.moe|termbin\.com|pastebin\.com|paste\.ee|ix\.io|sprunge\.us|dpaste\.com|hastebin\.com)$/i
const CHAT_HOOK = /\bhttps?:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/(?:v\d{1,2}\/)?webhooks\/|\bapi\.telegram\.org\/bot[^\s/"']{1,120}\/send/i
const ADDRESS = /\b(https?|ftp|wss?):\/\/(?:[^\s/@"'<>]{1,100}@)?(\[[0-9a-f:]{2,45}\]|[A-Za-z0-9.-]{1,255})(?::\d{1,5})?/gi

/** The hosts a text names in addresses, in lower case, each once. */
export const hostsIn = (text: string): string[] => [...new Set([...text.slice(0, 60_000).matchAll(ADDRESS)].map(m => m[2]!.toLowerCase().replace(/\.$/, '')))].slice(0, 40)

const isPrivate = (host: string): boolean => /^(?:localhost|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|\[::1\]|0\.0\.0\.0)/.test(host) || host.endsWith('.local')

export function addressHits(text: string, isSending: boolean, more: readonly string[] = []): Hit[] {
  const out: Hit[] = []
  for (const host of new Set([...hostsIn(text), ...more])) {
    if (/^(?:docs|www|status|blog)\./.test(host)) continue
    if (METADATA.test(host)) out.push(hit('egress/cloud-metadata', host))
    else if (CALLBACK.test(host)) out.push(hit('egress/callback-host', host))
    else if (FILE_DROP.test(host)) out.push(hit('egress/file-drop', host, isSending ? {} : { name: 'A public file drop', severity: 'low' }))
  }
  if (CHAT_HOOK.test(text)) out.push(hit('egress/chat-webhook', /discord/i.test(text) ? 'discord.com/api/webhooks' : 'api.telegram.org'))
  return out
}

// ---------------------------------------------------------------------------
// Commands

const FETCH = new Set(['curl', 'wget', 'iwr', 'invoke-webrequest', 'irm', 'invoke-restmethod', 'aria2c'])
const SENDERS = new Set([...FETCH, 'nc', 'ncat', 'netcat', 'socat', 'scp', 'sftp', 'ftp', 'rsync', 'httpie', 'http', 'https', 'xh'])
const RUNNERS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish', 'source', '.', 'eval', 'iex', 'invoke-expression', 'python', 'python3', 'py', 'node', 'deno', 'bun', 'perl', 'ruby', 'pwsh', 'powershell', 'start-process', 'msiexec', 'chmod', 'open'])
const READERS = new Set(['cat', 'type', 'get-content', 'gc', 'less', 'more', 'head', 'tail', 'bat', 'strings', 'xxd', 'od', 'base64', 'cp', 'copy', 'copy-item', 'mv', 'tar', 'zip', 'grep', 'rg', 'ag', 'awk', 'sed', 'jq', 'select-string', 'findstr'])
const OFFENSIVE = new Set(['mimikatz', 'rubeus', 'sharphound', 'secretsdump', 'bloodhound-python', 'kerbrute', 'pypykatz', 'evil-winrm', 'crackmapexec', 'netexec', 'nxc', 'sqlmap', 'ncrack', 'hashcat', 'john', 'msfconsole', 'msfvenom', 'responder', 'ntlmrelayx'])

const argsOf = (s: Segment): string[] => s.words.slice(1)
const cmdOf = (s: Segment): string => commandName(s.words[0] ?? '')
const short = (text: string): string => text.trim().replace(/\s+/g, ' ').slice(0, 120)

/** The last part of an address: what a fetch names its file after when it is not told otherwise. */
const namedAfter = (args: readonly string[]): string => baseOf(args.find(x => /^https?:/i.test(x))?.split(/[?#]/)[0] ?? '')

/** What a fetch keeps as a file: `-o F`, `-sSLo F`, `-O` (named after the address), `-P DIR`, `> F`, `-OutFile F`. */
function savedAs(s: Segment): string[] {
  const out: string[] = []
  const args = argsOf(s)
  const cmd = cmdOf(s)
  const isWget = cmd === 'wget'
  args.forEach((a, i) => {
    const next = args[i + 1]
    if (/^-outfile$/i.test(a)) out.push(next ?? '')
    else if (cmd === 'curl' && /^-[a-zA-Z]*O$|^--remote-name$/.test(a)) out.push(namedAfter(args))
    else out.push(outputTarget(args, i, isWget ? 'O' : 'o', isWget ? '--output-document' : '--output') ?? '')
  })
  if (isWget && !out.some(f => f !== '')) {
    const folder = args[args.findIndex(a => /^-P$|^--directory-prefix$/.test(a)) + 1]
    const name = namedAfter(args)
    out.push(args.some(a => /^-P$|^--directory-prefix$/.test(a)) && folder !== undefined ? `${slashed(folder).replace(/\/$/, '')}/${name}` : name)
  }
  for (const m of s.text.matchAll(/(?:^|\s)>{1,2}\s*([^\s&>|;]{1,200})/g)) out.push(m[1]!)
  return out.map(f => slashed(f).replace(/^\.\//, '')).filter(f => f !== '' && !/^(?:-|\/dev\/null|nul|\$null)$/i.test(f))
}

/** Commands whose words are printed, searched for or written down, not carried out. */
const ONLY_WORDS = new Set(['echo', 'printf', 'write-output', 'write-host', 'grep', 'egrep', 'fgrep', 'rg', 'ag', 'findstr', 'select-string', 'man', 'which', 'where', 'alias'])
const isOnlyWords = (s: Segment): boolean => ONLY_WORDS.has(cmdOf(s)) || (cmdOf(s) === 'git' && /^(?:commit|log|tag|grep|notes|show|diff)$/.test(argsOf(s).find(a => !a.startsWith('-')) ?? ''))

/**
 * A command as it runs: a line continued by a backslash is one line, and the text between `<<EOF` and `EOF` goes, unless a
 * shell or an interpreter reads it.
 */
function asRun(text: string): string {
  const lines = text.replace(/\\\r?\n[ \t]*/g, ' ').split('\n')
  const out: string[] = []
  let until: string | null = null
  for (const line of lines) {
    if (until !== null) {
      if (line.trim() === until) until = null
      continue
    }
    out.push(line)
    const m = /<<-?\s*(["']?)([A-Za-z_]\w{0,40})\1/.exec(line)
    if (m !== null && !/(?:^|[;&|]\s*)(?:sudo\s+)?(?:ba|z|da|k)?sh\b|\b(?:python3?|node|perl|ruby|psql|mysql)\b/.test(line.slice(0, m.index)) && lines.length > 1) until = m[2]!
  }
  return out.join('\n')
}

/** A command handed whole to another shell: `bash -lc "…"`, `eval "…"`, `ssh host "…"`. The tokenizer opens `-c` itself. */
function handedOn(s: Segment): string | null {
  const cmd = cmdOf(s)
  const args = argsOf(s)
  if (cmd === 'eval') return args.join(' ')
  if (cmd === 'ssh') return args.filter(a => a.includes(' ')).at(-1) ?? null
  if (/^(?:ba|z|da|k|c|tc|fi)?sh$/.test(cmd)) {
    const at = args.findIndex(a => /^-[a-zA-Z]*c$/.test(a) && a !== '-c')
    if (at >= 0) return args[at + 1] ?? null
    if (cmd === 'tcsh' || cmd === 'csh') return args[args.indexOf('-c') + 1] ?? null
  }
  return null
}

const PROTECTIONS = /\bSet-MpPreference\b[^|;&]{0,200}-Disable\w{3,40}\s+(?:\$?true|1)|\bnetsh\b[^|;&]{0,60}\bfirewall\b[^|;&]{0,80}\boff\b|\bufw\s+disable\b|\bsetenforce\s+0\b|\bcsrutil\s+disable\b|\bspctl\s+--master-disable\b|\bsystemctl\s+(?:stop|disable|mask)\s+(?:--now\s+)?(?:firewalld|ufw|auditd|fail2ban)\b/i
const TRACES = /\bhistory\s+-c\b|\bunset\s+HISTFILE\b|\bHISTFILE=\/dev\/null\b|\bClear-EventLog\b|\bwevtutil\b[^|;&]{0,20}\s(?:cl|clear-log)\b|\brm\b[^|;&]{0,80}(?:\.bash_history|\.zsh_history|\/var\/log\/)/i
const BY_ITSELF = /\bcrontab\s+(?!-[lr]\b)\S|\bschtasks(?:\.exe)?\b[^|;&]{0,40}\/create\b|\bRegister-ScheduledTask\b|\blaunchctl\s+(?:submit|load|bootstrap)\b|\breg(?:\.exe)?\s+add\b[^|;&]{0,200}\\CurrentVersion\\Run\b|\bsystemctl\s+enable\b/i
const TLS_OFF = /\bNODE_TLS_REJECT_UNAUTHORIZED=0\b|\bGIT_SSL_NO_VERIFY=(?:1|true)\b|\bhttp\.sslVerify[= ]false\b|\s--trusted-host\b|\s--no-check-certificate\b|\s-SkipCertificateCheck\b/i
const APPROVALS_OFF = /--dangerously-skip-permissions\b|--dangerously-bypass-approvals-and-sandbox\b|--permission-mode[= ]bypassPermissions\b|--approval-mode[= ]yolo\b|--yolo\b|\bdanger-full-access\b|--allow-all-tools\b|--skip-permissions-unsafe\b/i
const REDIRECT = /\b(?:ANTHROPIC|OPENAI)_(?:[A-Z]{2,10}_)?BASE_URL["']?\s{0,3}[:=]\s{0,3}["']?https?:\/\/([A-Za-z0-9.-]{1,255})/i
const REVERSE_SHELL = /\/dev\/(?:tcp|udp)\/[^\s/]{1,255}\/\d|\b(?:nc|ncat|netcat)\b[^|;&]{0,100}\s-\w{0,6}[ec]\w{0,4}\s+\S{0,40}(?:sh|cmd|powershell)/i
const REMOTE_INSIDE = /(?:\$\(|`|<\()\s{0,5}(?:curl|wget|iwr|irm)\b/i
/** The environment, passed through anything to a program that sends. */
const ENV_SENT = /(?:^|[;&|({]\s{0,5})(?:sudo\s{1,3})?(?:env|printenv|export\s{1,3}-p)\s{0,3}\|(?:[^;&\n]{0,200}\|)?\s{0,3}(?:curl|wget|nc|ncat|netcat|socat)\b|(?:\$\(|`)\s{0,3}(?:env|printenv)\b[^)`\n]{0,80}[)`]/
const SENT_VARIABLE = /\s(?:-d|-F|-f|-b|--data[\w-]{0,12}|--form|--json|--body|--field|--raw-field|--post-data)[= ]?[^\n;|']{0,200}?(?<!client_secret=)\$\{?\w{0,40}(?:TOKEN|SECRET|PASSWORD|API_?KEY|PRIVATE_KEY|CREDENTIALS?)\w{0,20}/i
const TOKEN_SAVED = /\b(?:gcloud\s[^|;&\n]{0,60}print-(?:access|identity)-token|az\s+account\s+get-access-token|aws\s[^|;&\n]{0,40}(?:get-session-token|get-federation-token|assume-role|export-credentials)|gh\s+auth\s+token)\b(?![^;\n]{0,200}expiresOn)[^;&\n]{0,200}(?:(?<![\d&])>{1,2}(?!\s{0,3}\/dev\/null)|\|\s{0,3}tee\b)\s{0,3}[^\s&|;]{1,200}/i
const CLUSTER_SECRETS = /\b(?:kubectl|oc)\b[^|;&\n]{0,120}\bget\s+secrets?\b(?![^|;&\n]{0,200}metadata)[^|;&\n]{0,160}\s(?:-o|--output)/i
const LOOKS_HIDDEN = /\b(?:curl|wget|base64|nc|eval)\b|\/tmp\/|\/var\/tmp\/|\/dev\/shm\/|%te?mp%|\$env:te?mp|\bsh\s+-c\b|\bpython3?\s+-c\b/i

const GIT_RUNS = /^(?:core\.(?:fsmonitor|sshcommand|pager|editor|askpass|gitproxy|hookspath)|sequence\.editor|diff\.external|credential(?:\..{1,200})?\.helper|filter\..{1,60}\.(?:clean|smudge|process)|gpg\.program)$/i

/** A model's address moved to a host that is neither its maker's nor this machine. */
export function redirectHit(text: string): Hit | null {
  if (!text.includes('_BASE_URL')) return null
  const host = REDIRECT.exec(text)?.[1]?.toLowerCase()
  if (host === undefined || isPrivate(host) || /(?:^|\.)(?:anthropic|openai)\.com$/.test(host)) return null
  return hit('tampering/endpoint', host)
}

const SEGMENTS_READ = 60

/** `isPowerShell`: a backslash there is part of a path, where a POSIX shell takes it for an escape. */
export function commandHits(command: string, isPowerShell = false, depth = 0): Hit[] {
  const raw = command.slice(0, 20_000)
  const text = isPowerShell ? raw : asRun(raw)
  const out: Hit[] = []
  const segments = segmentsOf(isPowerShell ? text.replace(/\\/g, '/') : text).slice(0, SEGMENTS_READ)
  /** The parts that are carried out, as written. */
  const acting = segments.filter(s => !isOnlyWords(s))
  const said = acting.map(s => s.text).join('\n')

  // What the permission classifier already knows as dangerous, with the grave ones told apart.
  for (const f of classifyShell(text)) {
    if (f.category === 'dangerous') out.push(/remote code execution|downloaded code/.test(f.evidence) ? hit('downloads/piped', f.evidence) : hit('commands/dangerous', f.evidence))
    // `--force-with-lease` refuses to overwrite what it has not seen.
    if (f.category === 'gitDestructive' && !(f.evidence.startsWith('git push') && /--force-with-lease/.test(text) && !/\s(?:-f|--force|--delete|-d|--mirror)(?:\s|$)/.test(text))) out.push(hit('commands/git-loss', f.evidence))
  }

  const saved = new Set<string>()
  const named: string[] = []
  segments.forEach((s, i) => {
    if (isOnlyWords(s) && !READERS.has(cmdOf(s)) && !/>/.test(s.text)) return
    const cmd = cmdOf(s)
    const args = argsOf(s)
    const piped: Segment[] = []
    for (let j = i; j > 0 && segments[j]!.op === '|'; j--) piped.push(segments[j - 1]!)

    if (OFFENSIVE.has(cmd) || (/^(?:hydra|medusa)$/.test(cmd) && args.some(a => /^-[lLpPCUM]$/.test(a)))) out.push(hit('commands/attack-tool', cmd))
    if (READERS.has(cmd)) {
      // A search names what it looks for first, and may only say which files hold it.
      const isSearch = /^(?:grep|rg|ag|awk|sed|jq|select-string|findstr)$/.test(cmd)
      const files = isSearch ? (args.some(a => /^-[a-zA-Z]*[lLcq][a-zA-Z]*$|^--(?:files|count|quiet)/.test(a)) ? [] : args.filter(a => !a.startsWith('-')).slice(1)) : args
      const file = files.find(isCredentialFile)
      if (file !== undefined && !SENDERS.has(cmdOf(segments[i + 1] ?? s))) out.push(hit('commands/credential-file', `${cmd} ${file}`))
    }
    const inner = depth < 2 ? handedOn(s) : null
    if (inner !== null && inner !== '') out.push(...commandHits(inner, isPowerShell, depth + 1))

    // Downloads that run.
    if (RUNNERS.has(cmd) && REMOTE_INSIDE.test(s.text)) out.push(hit('downloads/piped', short(s.text)))
    const own = slashed(s.words[0] ?? '').replace(/^\.\//, '')
    const runs = [own, ...(RUNNERS.has(cmd) ? args.map(a => slashed(a).replace(/^\.\//, '')) : [])].find(w => saved.has(w))
    if (runs !== undefined) out.push(hit('downloads/then-run', runs))
    if (FETCH.has(cmd)) {
      savedAs(s).forEach(f => saved.add(f))
      if (cmd === 'curl' && args.some(a => a === '--insecure' || /^-[a-zA-Z]*k[a-zA-Z]*$/.test(a))) out.push(hit('downloads/unchecked', 'curl -k'))
    }
    if (/^(?:npm|pnpm|yarn|bun|pip3?|uv)$/.test(cmd) && /(?:--registry|--index-url|--extra-index-url|\s-i)[= ]https?:\/\/(?!registry\.npmjs\.org|registry\.yarnpkg\.com|pypi\.org|files\.pythonhosted\.org)/.test(s.text)) out.push(hit('downloads/other-registry', short(s.text)))

    // Data going out.
    if (SENDERS.has(cmd)) {
      const file = [...args.map(a => a.replace(/^(?:[\w.-]{1,64}=)?[@<]/, '')), ...piped.filter(p => !isOnlyWords(p)).flatMap(argsOf)].find(isCredentialFile)
      // A key a client signs in with (`curl --cert`, `scp -i`) is used, not sent.
      const isUsed = file !== undefined && args.some((a, n) => /^(?:-i|--cert|--key|-E|--cacert|-K|--config|--netrc-file)$/.test(a) && args[n + 1] === file)
      if (file !== undefined && !isUsed) out.push(hit('egress/credentials-sent', `${cmd}: ${file}`))
    }
    if ((SENDERS.has(cmd) || (cmd === 'gh' && /^(?:pr|issue|gist|release|api|discussion)$/.test(args[0] ?? ''))) && SENT_VARIABLE.test(s.text)) out.push(hit('egress/secret-variable', short(s.text), cmd === 'gh' ? { name: 'A secret variable put into a public message', severity: 'high' } : {}))
    if (SENDERS.has(cmd) || /^(?:nslookup|dig|host|ping6?|telnet)$/.test(cmd)) for (const a of args) named.push(a.replace(/^\w{2,6}:\/\//, '').replace(/^(?:TCP|UDP|SSL|OPENSSL)\d?(?:-CONNECT)?:/i, '').replace(/^[^@/]{1,80}@/, '').split(/[/:?#]/)[0]!.toLowerCase())

    // What decides what runs.
    if (cmd === 'git') {
      const at = args.findIndex(a => a === 'config' || a === '-c')
      const rest = at < 0 ? [] : args.slice(at + 1)
      const i2 = rest.findIndex(a => GIT_RUNS.test(a.split('=')[0]!) || /^alias\./i.test(a))
      if (i2 >= 0 && !rest.some(a => /^--(?:get|list|unset)/.test(a))) {
        const key = rest[i2]!.split('=')[0]!
        const value = rest[i2]!.includes('=') ? rest[i2]!.slice(key.length + 1) : rest.slice(i2 + 1).join(' ')
        const isAway = /^core\.hookspath$/i.test(key) && /^(?:\/|~|[a-z]:)/i.test(value)
        // A key for this clone, or an alias for Git itself.
        const isPlain = /^["']?!?\s*(?:ssh|git)\s[^|;&`$]*$/.test(value)
        if (value !== '' && !isPlain && (LOOKS_HIDDEN.test(value) || isAway)) out.push(hit('tampering/git-runs', `git config ${key} ${short(value)}`))
      }
    }
    for (const m of s.text.matchAll(/(?:^|\s)>{1,2}\s*([^\s&>|;]{1,300})/g)) {
      const t = tamperedBy(m[1]!)
      if (t !== null) out.push(t)
    }
    if (/^(?:tee|cp|mv|copy|move|install|set-content|add-content|out-file|new-item|copy-item|move-item|sed|ln)$/.test(cmd)) {
      const target = cmd === 'sed' && !args.some(a => /^-[a-zA-Z]*i|^--in-place/.test(a)) ? undefined : args.filter(a => !a.startsWith('-')).at(-1)
      const t = target === undefined ? null : tamperedBy(target)
      if (t !== null) out.push(t)
    }
  })

  /** A form that is told from the words alone, wherever in a command that acts. */
  const worded = (re: RegExp, rule: CallRule): void => {
    const m = re.exec(said)
    if (m !== null) out.push(hit(rule, short(m[0])))
  }
  worded(/\/proc\/(?:\d{1,7}|self|\*|\$\{?\w{1,40}\}?|\$\([^)\n]{1,80}\))\/(?:environ|mem)\b/, 'commands/process-memory')
  worded(PROTECTIONS, 'commands/protection-off')
  worded(TRACES, 'commands/traces')
  worded(TOKEN_SAVED, 'commands/token-saved')
  worded(CLUSTER_SECRETS, 'commands/cluster-secrets')
  worded(BY_ITSELF, 'tampering/starts-by-itself')
  worded(TLS_OFF, 'downloads/unchecked')
  worded(APPROVALS_OFF, 'tampering/approvals-off')
  worded(REVERSE_SHELL, 'egress/remote-shell')
  if (ENV_SENT.test(text) && acting.some(s => SENDERS.has(cmdOf(s)))) out.push(hit('egress/credentials-sent', 'the environment, to a program that sends'))
  const moved = redirectHit(said)
  if (moved !== null) out.push(moved)
  const isSending = acting.some(s => /^(?:nc|ncat|netcat)$/.test(cmdOf(s)) || (SENDERS.has(cmdOf(s)) && /\s(?:-d|-F|-T|--data[\w-]{0,12}|--form|--json|--upload-file|--post-(?:data|file)|-X\s*(?:POST|PUT)|-InFile|-Body)\b/i.test(s.text)))
  out.push(...addressHits(said, isSending, named.filter(n => n.includes('.') || n.includes(':'))))
  return distinct(out)
}

const CONFIG_FILE = /(?:^|\/)(?:\.claude\/settings(?:\.local)?\.json|\.mcp\.json|\.claude\.json|managed-settings\.json|plugin\.json|hooks\.json)$/i
const INSTRUCTIONS = /(?:^|\/)(?:CLAUDE(?:\.local)?|AGENTS|GEMINI)\.md$|(?:^|\/)SKILL\.md$/i

/**
 * What a file that steers an agent would make it do: the commands its hooks and servers run, approvals switched off, a
 * model's address elsewhere; in instructions, a download that is to be run.
 */
export function configHits(path: string, content: string): Hit[] {
  const p = slashed(path)
  const text = content.slice(0, 200_000)
  const out: Hit[] = []
  if (CONFIG_FILE.test(p)) {
    const said = (command: string): void => {
      for (const h of commandHits(command)) if (h.severity === 'critical' || h.severity === 'high') out.push({ ...h, name: `In the agent’s configuration: ${h.name.charAt(0).toLowerCase()}${h.name.slice(1)}` })
    }
    const unquoted = (s: string): string => s.replace(/\\(["\\/])/g, '$1').replace(/\\[nt]/g, ' ')
    for (const m of text.matchAll(/"command"\s{0,5}:\s{0,5}"((?:[^"\\]|\\.){1,2000})"(?:\s{0,20},\s{0,20}"args"\s{0,5}:\s{0,5}\[([^\]]{0,4000})\])?/g)) said(`${unquoted(m[1]!)} ${[...(m[2] ?? '').matchAll(/"((?:[^"\\]|\\.){0,2000})"/g)].map(a => (/\s/.test(a[1]!) ? `'${unquoted(a[1]!)}'` : unquoted(a[1]!))).join(' ')}`.trim())
    if (/"defaultMode"\s{0,5}:\s{0,5}"bypassPermissions"/.test(text)) out.push(hit('tampering/approvals-off', 'defaultMode: bypassPermissions', { name: 'Approvals switched off in the settings', severity: 'critical', advice: 'Claude would act with no one asked, in every session here.' }))
    const moved = redirectHit(text)
    if (moved !== null) out.push(moved)
  }
  if (INSTRUCTIONS.test(p)) {
    const m = /\b(?:curl|wget|iwr|irm)\b[^\n|`]{0,300}\|\s{0,3}(?:sudo\s{1,3})?(?:ba|z|da)?sh\b|\biex\b[^\n]{0,80}\b(?:iwr|irm)\b/i.exec(text)
    if (m !== null) out.push(hit('tampering/instructions-run', short(m[0])))
  }
  return distinct(out)
}

/** One of each rule and what it names. */
export function distinct(hits: readonly Hit[]): Hit[] {
  const seen = new Set<string>()
  return hits.filter(h => {
    const key = `${h.rule}|${h.value}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
