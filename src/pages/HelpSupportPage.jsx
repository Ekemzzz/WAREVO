import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeftRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Keyboard,
  LifeBuoy,
  Mail,
  MessageCircle,
  Package,
  Phone,
  Plus,
  ReceiptText,
  Search,
  ShoppingCart,
  Send,
  Truck,
  Users,
} from 'lucide-react'

import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  SearchInput,
  Select,
  Tabs,
  Textarea,
} from '@/components/common'
import { StatCard } from '@/components/dashboard/StatCard'
import PageHeader from '@/components/layout/PageHeader'
import { useToast } from '@/context/ToastContext'
import { faqs, helpTopics, shortcuts } from '@/data/mockData'
import { cn } from '@/utils/cn'

// helpTopics stores icon names as strings so the data stays serialisable.
const topicIcons = {
  package: Package,
  'arrow-left-right': ArrowLeftRight,
  'shopping-cart': ShoppingCart,
  'receipt-text': ReceiptText,
  truck: Truck,
  users: Users,
}

const topicTones = ['accent', 'teal', 'sky', 'violet', 'amber', 'neutral']

const ticketTopics = ['Stock discrepancy', 'Purchase order', 'Sales & invoicing', 'Locations', 'Team access', 'Something else']

const channels = [
  {
    id: 'chat',
    icon: MessageCircle,
    label: 'Live chat',
    body: 'Mon–Sat, 7:00–20:00 EAT',
    action: 'Start chat',
    tone: 'accent',
    reply: 'Median wait 40 seconds',
  },
  {
    id: 'email',
    icon: Mail,
    label: 'Email support',
    body: 'support@warevo.app',
    action: 'Write an email',
    tone: 'teal',
    reply: 'Replies within 4 hours',
  },
  {
    id: 'phone',
    icon: Phone,
    label: 'Phone line',
    body: '+254 712 004 118',
    action: 'Call now',
    tone: 'sky',
    reply: 'Priority for Admin roles',
  },
]

const statusItems = [
  { label: 'Inventory API', state: 'Operational', tone: 'success' },
  { label: 'Barcode scanner sync', state: 'Operational', tone: 'success' },
  { label: 'Report exports', state: 'Degraded', tone: 'warning' },
  { label: 'Email notifications', state: 'Operational', tone: 'success' },
]

/* ------------------------------------------------------------- fragments -- */

function TopicCard({ topic, tone, index, onOpen }) {
  const Icon = topicIcons[topic.icon] ?? BookOpen
  return (
    <motion.button
      type="button"
      onClick={() => onOpen(topic)}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay: index * 0.05, ease: 'easeOut' }}
      className="group h-full rounded-xl border border-edge bg-card p-4 text-left transition-colors hover:border-teal/50 hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
    >
      <span
        className={cn(
          'flex h-10 w-10 items-center justify-center rounded-lg',
          tone === 'accent' && 'bg-accent/10 text-accent',
          tone === 'teal' && 'bg-teal/10 text-teal-soft',
          tone === 'sky' && 'bg-sky-500/10 text-sky-400',
          tone === 'violet' && 'bg-violet-500/10 text-violet-400',
          tone === 'amber' && 'bg-warning/10 text-warning',
          tone === 'neutral' && 'bg-white/5 text-mute',
        )}
      >
        <Icon className="h-5 w-5" />
      </span>
      <h3 className="mt-3 text-sm font-semibold text-ink">{topic.title}</h3>
      <p className="mt-1 text-xs leading-5 text-mute">{topic.body}</p>
      <p className="mt-3 flex items-center gap-1 text-xs font-semibold text-accent">
        {topic.articles} articles
        <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
      </p>
    </motion.button>
  )
}

function FaqItem({ faq, open, onToggle }) {
  return (
    <div
      className={cn(
        'rounded-lg border transition-colors',
        open ? 'border-teal/40 bg-teal/[0.04]' : 'border-edge bg-base/40 hover:border-teal/30',
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left"
      >
        <span className="min-w-0 flex-1 text-sm font-medium text-ink">{faq.question}</span>
        <ChevronDown
          className={cn(
            'h-4 w-4 shrink-0 text-mute transition-transform duration-200',
            open && 'rotate-180 text-teal-soft',
          )}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="overflow-hidden"
          >
            <p className="border-t border-edge/60 px-4 py-3.5 text-sm leading-6 text-mute">
              {faq.answer}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function Kbd({ children }) {
  return (
    <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-edge bg-base px-1.5 text-[11px] font-semibold text-ink/80">
      {children}
    </kbd>
  )
}

/* ----------------------------------------------------------------- page -- */

export default function HelpSupportPage() {
  const { push } = useToast()
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState('all')
  const [openFaq, setOpenFaq] = useState(faqs[0]?.id ?? null)
  const [ticket, setTicket] = useState({ open: false, topic: '', detail: '', email: '' })
  const [errors, setErrors] = useState({})

  const filteredTopics = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle || scope === 'faq') return helpTopics
    return helpTopics.filter((topic) =>
      [topic.title, topic.body, topic.icon].join(' ').toLowerCase().includes(needle),
    )
  }, [query, scope])

  const filteredFaqs = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle || scope === 'topics') return faqs
    return faqs.filter((faq) =>
      [faq.question, faq.answer].join(' ').toLowerCase().includes(needle),
    )
  }, [query, scope])

  const stats = [
    { id: 'response', label: 'Avg first response', value: '2h 14m', icon: 'calendar-clock', tone: 'accent', delta: '-18m', deltaDirection: 'down', deltaTone: 'success' },
    { id: 'open', label: 'Open tickets', value: '3', icon: LifeBuoy, tone: 'teal', delta: '1 urgent', deltaDirection: 'flat', deltaTone: 'danger' },
    { id: 'articles', label: 'Help articles', value: `${helpTopics.reduce((sum, topic) => sum + topic.articles, 0)}`, icon: BookOpen, tone: 'teal' },
    { id: 'uptime', label: 'Uptime (30 days)', value: '99.98%', icon: 'trending-up', tone: 'accent', delta: '+0.02', deltaDirection: 'up', deltaTone: 'success' },
  ]

  const openTopic = (topic) => {
    setQuery(topic.title)
    setScope('topics')
    push({
      title: topic.title,
      description: `${topic.articles} guides, the docs centre opens once Supabase is connected.`,
      tone: 'info',
    })
  }

  const submitTicket = () => {
    const nextErrors = {}
    if (!ticket.topic) nextErrors.topic = 'Pick what the ticket is about.'
    if (!ticket.detail.trim() || ticket.detail.trim().length < 12) {
      nextErrors.detail = 'Add at least a sentence so we can help faster.'
    }
    if (ticket.email && !ticket.email.includes('@')) nextErrors.email = 'Enter a valid email.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setTicket({ open: false, topic: '', detail: '', email: '' })
    push({
      title: 'Ticket queued',
      description: 'Ticket numbers and threads are created once Supabase is connected.',
      tone: 'success',
    })
  }

  return (
    <div>
      <PageHeader
        title="Help & Support"
        description="Guides, answers and direct lines to the WAREVO team."
      >
        <Button variant="secondary" onClick={() => push({ title: 'Connecting to live chat…', description: 'Chat transcripts need a Supabase session.', tone: 'info' })}>
          <MessageCircle className="h-4 w-4" />
          Live chat
        </Button>
        <Button onClick={() => setTicket((current) => ({ ...current, open: true }))}>
          <Plus className="h-4 w-4" />
          New ticket
        </Button>
      </PageHeader>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Search banner */}
        <Card className="lg:col-span-2" bodyClassName="p-5">
          <div className="flex items-start gap-4">
            <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-[#04231a] sm:flex">
              <LifeBuoy className="h-5.5 w-5.5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold text-ink">How can we help?</h2>
              <p className="mt-0.5 text-sm text-mute">
                Search guides and answers, or reach a human in one click.
              </p>
              <SearchInput
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onClear={() => setQuery('')}
                placeholder="Search stock transfers, POs, roles…"
                className="mt-4 sm:max-w-md"
                aria-label="Search help content"
              />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-xs text-mute/70">Popular:</span>
                {['Low stock', 'Transfer', 'Receive PO', 'Roles'].map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      setQuery(tag)
                      setScope('all')
                    }}
                    className="rounded-full border border-edge bg-base px-2.5 py-1 text-xs text-mute transition-colors hover:border-teal/50 hover:text-ink"
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Card>

        {/* Status */}
        <Card title="System status" subtitle="Updated 6 minutes ago" bodyClassName="p-2">
          <ul className="space-y-1">
            {statusItems.map((item) => (
              <li
                key={item.label}
                className="flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-white/[0.03]"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={cn(
                      'h-1.5 w-1.5 shrink-0 rounded-full',
                      item.tone === 'success' ? 'bg-success' : 'bg-warning',
                    )}
                  />
                  <span className="truncate text-sm text-ink/85">{item.label}</span>
                </span>
                <Badge tone={item.tone}>{item.state}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat, index) => (
          <StatCard key={stat.id} {...stat} index={index} />
        ))}
      </div>

      <Tabs
        value={scope}
        onChange={setScope}
        className="mt-6 w-fit"
        items={[
          { value: 'all', label: 'Everything', icon: Search },
          { value: 'topics', label: 'Guides', icon: BookOpen },
          { value: 'faq', label: 'FAQ', icon: CheckCircle2 },
        ]}
      />

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {scope !== 'faq' && (
            <section>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-mute">
                Browse by topic
              </h2>
              {filteredTopics.length === 0 ? (
                <div className="mt-3">
                  <EmptyState
                    icon={BookOpen}
                    title="No guides match that search"
                    description="Try a shorter phrase, or open a ticket and we will write it for you."
                  />
                </div>
              ) : (
                <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {filteredTopics.map((topic, index) => (
                    <TopicCard
                      key={topic.id}
                      topic={topic}
                      index={index}
                      tone={topicTones[helpTopics.indexOf(topic) % topicTones.length]}
                      onOpen={openTopic}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {scope !== 'topics' && (
            <section>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-mute">
                Frequently asked
              </h2>
              {filteredFaqs.length === 0 ? (
                <div className="mt-3">
                  <EmptyState
                    icon={Search}
                    title="No answers found"
                    description="We could not match that question, a support engineer can."
                  >
                    <Button size="sm" onClick={() => setTicket((current) => ({ ...current, open: true }))}>
                      Ask the team
                    </Button>
                  </EmptyState>
                </div>
              ) : (
                <div className="mt-3 space-y-2.5">
                  {filteredFaqs.map((faq) => (
                    <FaqItem
                      key={faq.id}
                      faq={faq}
                      open={openFaq === faq.id}
                      onToggle={() => setOpenFaq((current) => (current === faq.id ? null : faq.id))}
                    />
                  ))}
                </div>
              )}
            </section>
          )}
        </div>

        <div className="space-y-5">
          <Card title="Talk to us" subtitle="Pick whichever is fastest for you" bodyClassName="space-y-2.5 p-3">
            {channels.map((channel) => {
              const Icon = channel.icon
              return (
                <div
                  key={channel.id}
                  className="rounded-lg border border-edge/60 bg-base/40 p-3 transition-colors hover:border-teal/40 hover:bg-white/[0.03]"
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={cn(
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                        channel.tone === 'accent' && 'bg-accent/10 text-accent',
                        channel.tone === 'teal' && 'bg-teal/10 text-teal-soft',
                        channel.tone === 'sky' && 'bg-sky-500/10 text-sky-400',
                      )}
                    >
                      <Icon className="h-4.5 w-4.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink">{channel.label}</p>
                      <p className="truncate text-xs text-mute/70">{channel.body}</p>
                    </div>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-3">
                    <span className="text-[11px] text-mute/60">{channel.reply}</span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        push({
                          title: channel.action,
                          description: 'Support integrations are wired up in the Supabase step.',
                          tone: 'info',
                        })
                      }
                    >
                      {channel.action}
                    </Button>
                  </div>
                </div>
              )
            })}
          </Card>

          <Card title="Keyboard shortcuts" subtitle="Move faster without the mouse" bodyClassName="p-0">
            <ul className="divide-y divide-edge">
              {shortcuts.map((shortcut) => (
                <li key={shortcut.description} className="flex items-center justify-between gap-3 px-5 py-3">
                  <span className="min-w-0 text-xs text-mute">{shortcut.description}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {shortcut.keys.map((key, keyIndex) =>
                      key === 'then' ? (
                        <span key={`${shortcut.description}-then-${keyIndex}`} className="text-[11px] text-mute/50">
                          then
                        </span>
                      ) : (
                        <Kbd key={`${shortcut.description}-${key}`}>{key}</Kbd>
                      ),
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </Card>

          <Card bodyClassName="p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
                <Send className="h-4.5 w-4.5" />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-ink">Need a hand migrating?</h3>
                <p className="mt-1 text-xs leading-5 text-mute">
                  Send a spreadsheet and our team maps your columns, units and opening balances for you.
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() =>
                    push({
                      title: 'Migration request started',
                      description: 'Attach your file once the support inbox is connected.',
                      tone: 'info',
                    })
                  }
                >
                  Request migration
                </Button>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Ticket dialog */}
      <Modal
        open={ticket.open}
        onClose={() => setTicket({ open: false, topic: '', detail: '', email: '' })}
        title="New support ticket"
        description="One place for status updates and answers."
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setTicket({ open: false, topic: '', detail: '', email: '' })}
            >
              Cancel
            </Button>
            <Button onClick={submitTicket}>
              <Send className="h-4 w-4" />
              Submit ticket
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Select
            label="What is it about?"
            value={ticket.topic}
            error={errors.topic}
            onChange={(event) => setTicket({ ...ticket, topic: event.target.value })}
          >
            <option value="">Select a topic…</option>
            {ticketTopics.map((topic) => (
              <option key={topic} value={topic}>
                {topic}
              </option>
            ))}
          </Select>
          <Input
            label="Reply-to email"
            type="email"
            placeholder="you@company.com"
            value={ticket.email}
            error={errors.email}
            onChange={(event) => setTicket({ ...ticket, email: event.target.value })}
          />
          <Textarea
            label="Details"
            rows={4}
            placeholder="Tell us what happened, which SKU or document is involved, and what you expected."
            value={ticket.detail}
            error={errors.detail}
            hint="Include an SKU, PO or invoice number to skip the first round of questions."
            onChange={(event) => setTicket({ ...ticket, detail: event.target.value })}
          />
          <div className="flex items-center gap-3 rounded-lg border border-edge/60 bg-base/40 px-3 py-2.5">
            <Avatar name="Ada Kariuki" size="sm" tone="accent" />
            <p className="min-w-0 flex-1 truncate text-xs text-mute">
              Submitted as <span className="font-medium text-ink/85">Ada Kariuki</span> · Inventory Manager
            </p>
            <Keyboard className="h-4 w-4 shrink-0 text-mute/50" />
          </div>
        </div>
      </Modal>
    </div>
  )
}
