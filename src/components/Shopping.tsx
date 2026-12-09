import { NumberInput, QuantityStepper } from './NumberInput'
import { getProducts, setDescription } from '../lib/catalog'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import {
  Check,
  Plus,
  CalendarDays,
  Sparkles,
  Clock3,
  MapPin,
  LoaderCircle,
} from 'lucide-react'
import { categories, selectedStore } from '../lib/data'
import type { AppState, Category, Product, ShoppingItem } from '../lib/data'
import { useApp } from '../lib/state'
import {
  amountLabel,
  listAmount,
  useLearning,
  useQuantities,
} from '../lib/learning'
import type { Habit, Restock } from '../lib/learning'
import type { QuantitySuggestion } from '../lib/api/QuantitySuggestion'
import { Modal, SectionTitle } from './ui'
import { FoodIcon } from './FoodIcon'
import { ImageField } from './ImageField'
import { HoldButton } from './HoldButton'
import { StoreCombobox } from './StoreCombobox'
import { shoppingQuantity } from '../lib/meal-shopping'
import { cleanItem } from '../lib/sync'
import { useShoppingLayout } from '../lib/shopping-layout'
import { Confetti, type Burst } from './Confetti'
import { PhotoCapture, photoError, queueItemJob } from './PhotoCapture'
import { PhotoButton } from './PhotoButton'
import { PendingItems } from './PendingItems'
import { approveAiAdded } from '../lib/ai-added'
import { ItemSearch } from './ItemSearch'
import { post, uploadImage } from '../lib/http'
import type { ItemDetailsProposal } from '../lib/api/ItemDetailsProposal'

const categoryColors: Partial<Record<Category, string>> = {
  'Fruit & vegetables': 'produce',
  Fruits: 'produce',
  Vegetables: 'produce',
  'Milk & eggs': 'dairy',
  Cheese: 'dairy',
  Bread: 'bread',
  Pastries: 'bread',
  'Grain products': 'grains',
  Fish: 'fish',
  Meat: 'fish',
  'Dairy & eggs': 'dairy',
  'Bread & pastries': 'bread',
  'Grains & pasta': 'grains',
  'Meat & fish': 'fish',
}
const quickUnits = ['pc', 'pack', 'g', 'kg', 'L']
// Long enough to read as a confirmation, short enough to never feel slow.
const CHECK_DELAY = 230

type TripSummary = {
  key: number
  count: number
  minutes: number | null
  store: string
  items: ShoppingItem[]
}

function usualLabel(
  habit: Habit | undefined,
  suggestion: QuantitySuggestion | undefined,
) {
  if (suggestion?.source === 'rate' && suggestion.coversDays)
    return `${amountLabel(suggestion.quantity, suggestion.unit)} · lasts ~${Math.round(suggestion.coversDays)} days`
  if (!habit?.quantity || !habit.unit) return ''
  return `Usually ${amountLabel(habit.quantity, habit.unit)}${
    habit.intervalDays ? ` · every ${habit.intervalDays} days` : ''
  }`
}
function daysLeftLabel(days: number | null | undefined) {
  if (days === null || days === undefined) return 'Due again'
  if (days < 0.5) return 'Probably out'
  if (days < 1.5) return '~1 day left'
  return `~${Math.round(days)} days left`
}
function center(event: MouseEvent<HTMLElement>) {
  const rect = event.currentTarget.getBoundingClientRect()
  // Keyboard activation reports 0,0; start from the middle instead.
  const keyboard = event.detail === 0
  return {
    x: keyboard ? rect.width / 2 : event.clientX - rect.left,
    y: keyboard ? rect.height / 2 : event.clientY - rect.top,
    pageX: rect.left + rect.width / 2,
    pageY: rect.top + rect.height / 2,
  }
}

export function Shopping() {
  const { state, update, action, shoppingItems, session } = useApp()
  const { groupByCategory } = useShoppingLayout(session.user.id)
  const { insights } = useLearning()
  const quantities = useQuantities()
  const reduced = useReducedMotion() ?? false
  const [addName, setAddName] = useState<string | null>(null)
  const [edit, setEdit] = useState<ShoppingItem | null>(null)
  const [restockDetail, setRestockDetail] = useState<Restock | null>(null)
  const [message, setMessage] = useState('')
  const [showToast, setShowToast] = useState(false)
  const [burst, setBurst] = useState<Burst | null>(null)
  const [celebrating, setCelebrating] = useState(false)
  const [summary, setSummary] = useState<TripSummary | null>(null)
  const messageTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastCheck = useRef<{ x: number; y: number; at: number } | null>(null)
  const store = useMemo(
    () => selectedStore(state),
    [state.stores, state.storeId, state.groups],
  )
  const active = useMemo(
    () => shoppingItems.filter((i) => !i.checked),
    [shoppingItems],
  )
  const checked = useMemo(
    () => shoppingItems.filter((i) => i.checked),
    [shoppingItems],
  )
  const sections = useMemo(() => {
    const categoryOrder = [
      ...new Set([...store.order, ...active.map((item) => item.category)]),
    ]
    const sorted = categoryOrder.flatMap((category) =>
      active.filter((item) => item.category === category),
    )
    return groupByCategory
      ? categoryOrder.map((category) => ({
          category,
          items: sorted.filter((item) => item.category === category),
        }))
      : [{ category: null, items: sorted }]
  }, [active, store.order, groupByCategory])
  const products = useMemo(
    () =>
      getProducts(state, false).map((p) => ({
        ...p,
        category: state.productGroups?.[p.id] ?? p.category,
      })),
    [state],
  )
  const habits = useMemo(
    () => new Map(insights.habits.map((habit) => [habit.productId, habit])),
    [insights.habits],
  )
  const onList = useMemo(() => new Set(active.map((i) => i.id)), [active])
  const usual = useMemo(
    () =>
      insights.habits
        .filter((habit) => !onList.has(habit.productId))
        .sort((a, b) => b.purchases - a.purchases)
        .flatMap((habit) => products.filter((p) => p.id === habit.productId))
        .slice(0, 6),
    [insights.habits, onList, products],
  )
  const restock = insights.restock.filter(
    (suggestion) => !onList.has(suggestion.product.id),
  )

  function announce(text: string, visible = true) {
    setMessage(text)
    setShowToast(visible)
    if (messageTimer.current) clearTimeout(messageTimer.current)
    messageTimer.current = setTimeout(() => setMessage(''), 3200)
  }
  function add(product: Product, note?: string) {
    action({
      type: 'addItem',
      productId: product.id,
      ...listAmount(quantities.get(product.id), habits.get(product.id)),
      note: note ?? '',
      accumulate: false,
    })
    announce(
      note
        ? `${product.name} (${note}) added to your list`
        : `${product.name} added to your list`,
    )
  }
  function addRestock(suggestion: Restock) {
    action({
      type: 'addItem',
      productId: suggestion.product.id,
      quantity: suggestion.quantity || 1,
      unit: suggestion.unit || 'pc',
      note: '',
      accumulate: false,
    })
    feedback(suggestion, 'accepted')
    announce(`${suggestion.product.name} added to your list`)
  }
  function feedback(
    suggestion: Restock,
    status: 'accepted' | 'snoozed' | 'dismissed',
  ) {
    update((s) => ({
      ...s,
      suggestionFeedback: {
        ...s.suggestionFeedback,
        ['restock:' + suggestion.product.id]: {
          status,
          at: new Date().toISOString(),
          until:
            status === 'snoozed'
              ? new Date(Date.now() + 3 * 86400000).toISOString()
              : null,
        },
      },
    }))
  }
  function toggle(item: ShoppingItem, origin?: { x: number; y: number }) {
    action({
      type: 'checkItem',
      id: item.id,
      checked: !item.checked,
      expected: cleanItem(item),
    })
    announce(
      item.checked
        ? `${item.name} moved back to your list`
        : `${item.name} checked`,
      false,
    )
    if (!item.checked) {
      if (origin) lastCheck.current = { ...origin, at: Date.now() }
      if (typeof navigator !== 'undefined' && navigator.vibrate)
        navigator.vibrate(18)
    }
  }
  // Tiles are memoized; route their callbacks through a ref so a new
  // household snapshot does not re-render every tile.
  const toggleRef = useRef(toggle)
  toggleRef.current = toggle
  const onToggle = useCallback(
    (item: ShoppingItem, origin?: { x: number; y: number }) =>
      toggleRef.current(item, origin),
    [],
  )
  const onEdit = useCallback((item: ShoppingItem) => setEdit(item), [])

  // Celebrate when this device checks the last remaining item.
  const previousActive = useRef(active.length)
  useEffect(() => {
    const before = previousActive.current
    previousActive.current = active.length
    const recent = lastCheck.current
    if (
      before > 0 &&
      active.length === 0 &&
      recent &&
      Date.now() - recent.at < 2000
    ) {
      setBurst({ x: recent.x, y: recent.y, key: Date.now(), amount: 110 })
      setCelebrating(true)
    }
    if (active.length > 0) setCelebrating(false)
  }, [active.length])

  function finishTrip(event: MouseEvent<HTMLButtonElement>) {
    const times = checked
      .map((item) => Date.parse(state.purchases?.[item.id] ?? ''))
      .filter(Number.isFinite)
    const minutes = times.length
      ? Math.round((Date.now() - Math.min(...times)) / 60000)
      : null
    setSummary({
      key: Date.now(),
      count: checked.length,
      minutes:
        minutes !== null && minutes >= 1 && minutes <= 240 ? minutes : null,
      store: store.name,
      items: checked,
    })
    const rect = event.currentTarget.getBoundingClientRect()
    setBurst({
      x: rect.left + rect.width / 2,
      y: rect.top,
      key: Date.now(),
      amount: 70,
    })
    action({ type: 'finishTrip' })
  }

  return (
    <>
      <div className="shopping-heading">
        <h1>Shopping list</h1>
        <StoreCombobox />
      </div>
      <p id="entry-gesture-help" className="sr-only">
        Tap to check or restore. Hold to edit, or use right-click or Shift+F10.
      </p>
      <div className="shopping-layout">
        <div className="shopping-main">
          <ItemSearch
            id="product"
            state={state}
            products={products}
            label="Add a shopping item"
            submitLabel="Add item"
            placeholder="What do we need?"
            score={(id) => habits.get(id)?.purchases ?? 0}
            idle={usual}
            idleCaption="Usually on our list"
            describe={(p) =>
              onList.has(p.id)
                ? 'Already on the list'
                : usualLabel(habits.get(p.id), quantities.get(p.id)) ||
                  p.category
            }
            onPick={add}
            onCreate={(name) => setAddName(name)}
          >
            <PhotoCapture onQueued={(text) => announce(text)} />
          </ItemSearch>
          <AnimatePresence initial={false}>
            {restock.length > 0 && (
              <motion.section
                className="running-low"
                aria-label="Running low"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.25, ease: [0.2, 0.8, 0.2, 1] }}
              >
                <h2>
                  <Clock3 size={14} /> Running low
                  <span className="sr-only">
                    . Tap to add, hold for details.
                  </span>
                </h2>
                <div className="running-low-row">
                  <AnimatePresence initial={false} mode="popLayout">
                    {restock.map((suggestion) => (
                      <motion.div
                        key={suggestion.product.id}
                        layout="position"
                        initial={{ opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.6 }}
                        transition={{
                          type: 'spring',
                          stiffness: 520,
                          damping: 34,
                        }}
                      >
                        <HoldButton
                          className="restock-chip"
                          aria-label={`Add ${amountLabel(suggestion.quantity || 1, suggestion.unit || 'pc')} ${suggestion.product.name}, ${daysLeftLabel(suggestion.daysLeft)}`}
                          onPress={() => addRestock(suggestion)}
                          onHold={() => setRestockDetail(suggestion)}
                        >
                          <span className="restock-chip-icon">
                            <FoodIcon
                              value={suggestion.product.icon}
                              image={
                                state.productImages?.[suggestion.product.id] ||
                                suggestion.product.image
                              }
                              productId={suggestion.product.id}
                              name={suggestion.product.name}
                            />
                          </span>
                          <span>
                            <strong>{suggestion.product.name}</strong>
                            <small>
                              {daysLeftLabel(suggestion.daysLeft)}
                              {suggestion.quantity
                                ? ` · ${amountLabel(suggestion.quantity, suggestion.unit || 'pc')}`
                                : ''}
                            </small>
                          </span>
                          <Plus size={16} />
                        </HoldButton>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              </motion.section>
            )}
          </AnimatePresence>
          <PendingItems />
          {active.length === 0 && (
            <div className={`basket-empty ${celebrating ? 'celebrate' : ''}`}>
              <span className="basket-empty-art" aria-hidden="true">
                <FoodIcon value="🧺" />
                {checked.length > 0 && (
                  <span className="basket-empty-check">
                    <Check size={18} strokeWidth={3} />
                  </span>
                )}
              </span>
              <h3>
                {checked.length ? 'Basket complete!' : 'Room for good things'}
              </h3>
              <p>
                {checked.length
                  ? 'Everything’s checked. Finish the trip when you’re done.'
                  : 'Add a few groceries or plan a lunch. We’ll gather the ingredients.'}
              </p>
            </div>
          )}
          <div className="shopping-groups">
            {sections.map(
              ({ category, items }) =>
                items.length > 0 && (
                  <section
                    className="shopping-group"
                    key={category ?? 'all'}
                    aria-label={category ?? 'Shopping items'}
                  >
                    {category && (
                      <SectionTitle title={category} count={items.length} />
                    )}
                    <div className="item-grid">
                      <AnimatePresence mode="popLayout" initial={false}>
                        {items.map((item) => (
                          <ItemTile
                            key={item.id}
                            item={item}
                            aiAdded={!!state.aiAdded?.[item.id]}
                            image={state.productImages?.[item.id] || item.image}
                            onToggle={onToggle}
                            onEdit={onEdit}
                            reduced={reduced}
                          />
                        ))}
                      </AnimatePresence>
                    </div>
                  </section>
                ),
            )}
          </div>
          <AnimatePresence initial={false}>
            {checked.length > 0 && (
              <motion.section
                className="recently-checked"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.2 } }}
              >
                <SectionTitle title="Recently checked" count={checked.length}>
                  <button className="finish-trip-button" onClick={finishTrip}>
                    <Check size={15} strokeWidth={2.6} />
                    Finish trip
                  </button>
                </SectionTitle>
                <div className="checked-items">
                  <AnimatePresence initial={false} mode="popLayout">
                    {checked.map((item) => (
                      <motion.div
                        layout="position"
                        key={item.id}
                        initial={{ opacity: 0, y: -10, scale: 0.9 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.8 }}
                        transition={{
                          type: 'spring',
                          stiffness: 500,
                          damping: 36,
                        }}
                      >
                        <HoldButton
                          className="checked-item"
                          aria-label={`Restore ${item.name}`}
                          onPress={() => toggle(item)}
                          onHold={() => setEdit(item)}
                          aria-describedby="entry-gesture-help"
                        >
                          <span>
                            <FoodIcon
                              productId={item.id}
                              name={item.name}
                              image={
                                state.productImages?.[item.id] || item.image
                              }
                              value={item.icon}
                            />
                          </span>
                          <span>{item.name}</span>
                          {state.aiAdded?.[item.id] && (
                            <Sparkles
                              size={13}
                              className="ai-chip-mark"
                              aria-label="Added by AI"
                            />
                          )}
                          <Check size={14} />
                        </HoldButton>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              </motion.section>
            )}
          </AnimatePresence>
        </div>
      </div>
      <span className="sr-only" role="status">
        {message}
      </span>
      <AnimatePresence>
        {message && showToast && (
          <motion.div
            aria-hidden="true"
            className="toast"
            initial={{ opacity: 0, y: 20, x: '-50%' }}
            animate={{ opacity: 1, y: 0, x: '-50%' }}
            exit={{ opacity: 0, y: 20, x: '-50%' }}
            transition={{ type: 'spring', stiffness: 500, damping: 36 }}
          >
            <Check size={17} />
            {message}
          </motion.div>
        )}
      </AnimatePresence>
      <Confetti burst={burst} />
      {summary && (
        <TripSummaryDialog
          summary={summary}
          nextTrip={insights.nextShoppingDay}
          onClose={() => setSummary(null)}
        />
      )}
      {restockDetail && (
        <Modal
          open
          onOpenChange={(open) => {
            if (!open) setRestockDetail(null)
          }}
          title={restockDetail.product.name}
          description={restockDetail.reason}
          className="compact-modal"
        >
          <div className="restock-detail-actions">
            <button
              className="primary-button"
              onClick={() => {
                addRestock(restockDetail)
                setRestockDetail(null)
              }}
            >
              <Plus size={18} /> Add{' '}
              {restockDetail.quantity
                ? amountLabel(
                    restockDetail.quantity,
                    restockDetail.unit || 'pc',
                  )
                : ''}{' '}
              to list
            </button>
            <button
              className="secondary-button"
              onClick={() => {
                feedback(restockDetail, 'snoozed')
                setRestockDetail(null)
              }}
            >
              Snooze 3 days
            </button>
            <button
              className="text-button"
              onClick={() => {
                feedback(restockDetail, 'dismissed')
                setRestockDetail(null)
              }}
            >
              Dismiss until next purchase
            </button>
          </div>
        </Modal>
      )}
      {addName !== null && (
        <ItemEditor
          open
          onClose={() => setAddName(null)}
          initialName={addName}
          onQueued={announce}
        />
      )}
      {edit && <ItemEditor open onClose={() => setEdit(null)} item={edit} />}
    </>
  )
}

const ItemTile = memo(function ItemTile({
  item,
  aiAdded,
  image,
  onToggle,
  onEdit,
  reduced,
}: {
  item: ShoppingItem
  aiAdded: boolean
  image?: string
  onToggle: (item: ShoppingItem, origin?: { x: number; y: number }) => void
  onEdit: (item: ShoppingItem) => void
  reduced: boolean
}) {
  const [tap, setTap] = useState<{ x: number; y: number } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )
  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, scale: 0.85 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{
        opacity: 0,
        scale: 0.6,
        transition: { duration: 0.18, ease: [0.4, 0, 1, 1] },
      }}
      transition={{ type: 'spring', stiffness: 520, damping: 38, mass: 0.8 }}
      className={`item-tile ${categoryColors[item.category] ?? 'other'} ${item.autoAdded ? 'auto-added' : ''} ${aiAdded ? 'ai-added' : ''} ${tap ? 'is-checking' : ''}`}
      style={
        tap
          ? ({
              '--tap-x': `${tap.x}px`,
              '--tap-y': `${tap.y}px`,
            } as CSSProperties)
          : undefined
      }
    >
      <HoldButton
        className="tile-check"
        aria-label={`Check ${item.name}`}
        onPress={(event) => {
          if (timer.current) return
          const point = center(event)
          const origin = { x: point.pageX, y: point.pageY }
          if (reduced) {
            onToggle(item, origin)
            return
          }
          setTap({ x: point.x, y: point.y })
          timer.current = setTimeout(() => {
            timer.current = null
            setTap(null)
            onToggle(item, origin)
          }, CHECK_DELAY)
        }}
        onHold={() => onEdit(item)}
        aria-describedby="entry-gesture-help"
      >
        <span className="tile-emoji" aria-hidden="true">
          <FoodIcon
            productId={item.id}
            name={item.name}
            image={image}
            value={item.icon}
          />
        </span>
        <strong>{item.name}</strong>
        <span className="tile-quantity">{shoppingQuantity(item)}</span>
        {item.note && <span className="tile-note">{item.note}</span>}
        {item.autoAdded && (
          <span className="meal-plan-badge">
            <CalendarDays size={10} />
            Meal plan
          </span>
        )}
        {aiAdded && (
          <span className="ai-badge" title="Added by AI">
            <Sparkles size={10} />
            AI
          </span>
        )}
        <span className="tile-burst" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M5 12.5l4.2 4.2L19 7" />
          </svg>
        </span>
      </HoldButton>
    </motion.div>
  )
})

function TripSummaryDialog({
  summary,
  nextTrip,
  onClose,
}: {
  summary: TripSummary
  nextTrip: string | null
  onClose: () => void
}) {
  const next = nextTrip
    ? new Date(`${nextTrip}T12:00:00`).toLocaleDateString('en-GB', {
        weekday: 'long',
      })
    : null
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title="Trip complete!"
      description="Everything checked is now counted as bought, and the list is ready for next time."
      className="trip-summary"
    >
      <div className="trip-summary-art" aria-hidden="true">
        <svg viewBox="0 0 52 52" className="trip-summary-check">
          <circle cx="26" cy="26" r="24" />
          <path d="M15 27l7 7 15-16" />
        </svg>
        <div className="trip-summary-items">
          {summary.items.slice(0, 8).map((item, index, shown) => (
            <span
              key={item.id}
              style={
                {
                  '--i': index,
                  '--angle': `${(index - (shown.length - 1) / 2) * Math.min(26, 168 / Math.max(shown.length - 1, 1))}deg`,
                } as CSSProperties
              }
            >
              <FoodIcon
                productId={item.id}
                name={item.name}
                image={item.image}
                value={item.icon}
              />
            </span>
          ))}
        </div>
      </div>
      <dl className="trip-summary-stats">
        <div>
          <dt>Items</dt>
          <dd>{summary.count}</dd>
        </div>
        {summary.minutes !== null && (
          <div>
            <dt>Minutes</dt>
            <dd>{summary.minutes}</dd>
          </div>
        )}
        <div>
          <dt>
            <MapPin size={12} /> Shop
          </dt>
          <dd className="trip-summary-store">{summary.store}</dd>
        </div>
      </dl>
      {next && (
        <p className="trip-summary-next">
          <Sparkles size={15} /> We’ll keep an eye on what runs low before{' '}
          {next}.
        </p>
      )}
      <button className="primary-button" onClick={onClose} autoFocus>
        <Check size={18} /> Done
      </button>
    </Modal>
  )
}

export function ItemEditor({
  open,
  onClose,
  initialName = '',
  item,
  destination = 'list',
  onAdded,
  onQueued,
}: {
  open: boolean
  onClose: () => void
  initialName?: string
  item?: ShoppingItem
  /** New items go on the shopping list, or straight into the cupboard. */
  destination?: 'list' | 'pantry'
  onAdded?: (product: Product) => void
  /** Confirms an item handed to the AI to fill in and add in the background. */
  onQueued?: (message: string) => void
}) {
  const { state, update, action, groups, session, status } = useApp()
  const [name, setName] = useState(item?.name ?? initialName)
  const [category, setCategory] = useState<Category>(
    item?.category ?? groups[0],
  )
  const [quantity, setQuantity] = useState(item?.quantity ?? 1)
  const [unit, setUnit] = useState(item?.unit ?? 'pc')
  const [note, setNote] = useState(item?.note ?? '')
  const [pictureBusy, setPictureBusy] = useState(false)
  const [image, setImage] = useState(
    state.productImages?.[item?.id ?? ''] ?? item?.image ?? '',
  )
  // An existing item recognized from a photo; otherwise match by name.
  const [matchedId, setMatchedId] = useState<string | null>(null)
  const products = getProducts(state)
  const existing =
    (matchedId && products.find((p) => p.id === matchedId)) ||
    products.find((p) => p.name.toLowerCase() === name.trim().toLowerCase())
  const multipleAmounts = (item?.amounts?.length ?? 0) > 1
  // How much would last until the trip after next, from the consumption rate.
  const quantities = useQuantities()
  const suggested = quantities.get(item?.id ?? existing?.id ?? '')
  const suggestedId = !item && existing ? existing.id : null
  useEffect(() => {
    // A new entry for a known item starts at its suggested amount.
    const next = suggestedId ? quantities.get(suggestedId) : undefined
    if (!next) return
    if (!touched.current.has('quantity')) setQuantity(next.quantity)
    if (!touched.current.has('unit')) setUnit(next.unit)
  }, [suggestedId, quantities])
  const offerSuggested =
    destination === 'list' &&
    !multipleAmounts &&
    suggested?.source === 'rate' &&
    (suggested.quantity !== quantity || suggested.unit !== unit)
  // Only the family's own items can be one-offs; built-in ones stay.
  const customItem = item && state.customProducts.find((p) => p.id === item.id)
  const canOneOff = destination === 'list' && (item ? !!customItem : !existing)
  const [oneOff, setOneOff] = useState(!!customItem?.oneOff)
  // A note can become the item's description, the default for next time.
  const catalogProduct = item
    ? products.find((p) => p.id === item.id)
    : existing || undefined
  const canKeepNote =
    destination === 'list' &&
    !!catalogProduct &&
    !(canOneOff && oneOff) &&
    note.trim() !== (catalogProduct.description ?? '')
  const [keepNote, setKeepNote] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  // Fields the family set themselves; AI suggestions never replace them.
  const touched = useRef(new Set<string>())
  const touch =
    <T,>(field: string, set: (value: T) => void) =>
    (value: T) => {
      touched.current.add(field)
      set(value)
    }
  const [filling, setFilling] = useState(false)
  const [photos, setPhotos] = useState<string[]>([])
  const [uploading, setUploading] = useState(false)
  const [suggestedShelfLife, setSuggestedShelfLife] = useState<number | null>(
    null,
  )
  const [fillError, setFillError] = useState('')
  // An English name or an existing item the AI thinks the typed name means.
  const [nameSuggestion, setNameSuggestion] = useState<{
    typed: string
    name: string
    productId: string | null
  } | null>(null)
  const suggestionRun = useRef(0)
  function offerName(typed: string, details: ItemDetailsProposal) {
    const match = details.productId
      ? products.find((p) => p.id === details.productId)
      : undefined
    const suggested = match?.name ?? details.name.trim()
    setNameSuggestion(
      suggested && suggested.toLowerCase() !== typed.trim().toLowerCase()
        ? { typed, name: suggested, productId: match?.id ?? null }
        : match
          ? { typed, name: suggested, productId: match.id }
          : null,
    )
  }
  function acceptName() {
    if (!nameSuggestion) return
    touched.current.add('name')
    setName(nameSuggestion.name)
    setMatchedId(nameSuggestion.productId)
    if (nameSuggestion.productId)
      setImage(state.productImages?.[nameSuggestion.productId] ?? '')
    setNameSuggestion(null)
  }
  // Suggest a name for a new item shortly after typing stops. Only the
  // group and shelf life are filled in quietly; the rest stays explicit.
  const typedName = name.trim()
  const canSuggest =
    !item &&
    session.aiEnabled &&
    status !== 'offline' &&
    !!typedName &&
    !existing &&
    !photos.length
  useEffect(() => {
    if (!canSuggest) return
    const run = ++suggestionRun.current
    const timer = setTimeout(async () => {
      try {
        const details = await post<ItemDetailsProposal>('/ai/item-details', {
          name: typedName,
          suggestName: true,
          images: [],
          quantity: null,
          unit: null,
          note: null,
          group: touched.current.has('group') ? category : null,
        })
        if (run !== suggestionRun.current) return
        offerName(typedName, details)
        if (!details.productId) {
          if (!touched.current.has('group')) setCategory(details.group)
          setSuggestedShelfLife(details.shelfLifeDays ?? null)
        }
      } catch {
        // Suggestions are optional; the family can add the item as typed.
      }
    }, 700)
    return () => {
      clearTimeout(timer)
      suggestionRun.current++
    }
  }, [canSuggest, typedName])
  async function fillWithAi(images = photos) {
    setFilling(true)
    setFillError('')
    const known = touched.current
    const typed = known.has('name') || !images.length ? name.trim() : ''
    try {
      const details = await post<ItemDetailsProposal>('/ai/item-details', {
        name: typed,
        suggestName: !!typed && !existing,
        images,
        quantity: known.has('quantity') ? quantity : null,
        unit: known.has('unit') ? unit : null,
        note: known.has('note') && note.trim() ? note : null,
        group: existing
          ? existing.category
          : known.has('group')
            ? category
            : null,
      })
      const found = details.productId
        ? products.find((p) => p.id === details.productId)
        : undefined
      // A typed name stays as typed; a better one is offered instead.
      const match = typed ? existing || undefined : found
      if (typed) {
        if (!existing) offerName(typed, details)
      } else {
        setMatchedId(match?.id ?? null)
        setName(match?.name ?? details.name)
      }
      if (!known.has('quantity')) setQuantity(details.quantity)
      if (!known.has('unit')) setUnit(details.unit)
      if (!known.has('note') || !note.trim()) setNote(details.note)
      if (!match && !known.has('group')) setCategory(details.group)
      setSuggestedShelfLife(match ? null : (details.shelfLifeDays ?? null))
      // Existing items keep their picture; new ones get an icon drawn in
      // the background once saved.
      if (match) setImage(state.productImages?.[match.id] ?? '')
    } catch (error) {
      setFillError(
        error instanceof TypeError
          ? 'Cannot reach the server. Check your connection and try again.'
          : error instanceof Error
            ? error.message
            : 'Please try again.',
      )
    } finally {
      setFilling(false)
    }
  }
  const [queueing, setQueueing] = useState(false)
  // Hands the item to the server, which fills in the rest and adds it even
  // if this page closes, so the family can carry on straight away.
  async function addInBackground() {
    setQueueing(true)
    setFillError('')
    const known = touched.current
    const typed = name.trim()
    try {
      await queueItemJob(
        {
          name: known.has('name') || !photos.length ? typed : '',
          photos,
          quantity: known.has('quantity') ? quantity : null,
          unit: known.has('unit') ? unit : null,
          note: known.has('note') && note.trim() ? note : null,
          group: !existing && known.has('group') ? category : null,
          productId: existing?.id ?? null,
          image: !existing && image ? image : null,
        },
        destination,
      )
      const subject = existing?.name ?? (typed || 'it')
      onQueued?.(
        destination === 'pantry'
          ? `Got it — we’ll fill in ${subject} and add it to the cupboard in the background.`
          : `Got it — we’ll fill in ${subject} and add it to the list in the background.`,
      )
      onClose()
    } catch (error) {
      setFillError(photoError(error))
    } finally {
      setQueueing(false)
    }
  }
  async function addPhoto(file: File) {
    setUploading(true)
    setFillError('')
    try {
      // Kept at full resolution with the item for later use.
      const url = await uploadImage(file, true)
      const next = [...photos, url].slice(-4)
      setPhotos(next)
      setUploading(false)
      if (session.aiEnabled) await fillWithAi(next)
    } catch (error) {
      setFillError(error instanceof Error ? error.message : 'Please try again.')
    } finally {
      setUploading(false)
    }
  }
  // Show a picture that is still generating (for example after reopening).
  useEffect(() => {
    if (pictureBusy) setMoreOpen(true)
  }, [pictureBusy])
  const busy = filling || uploading || queueing
  return (
    <Modal
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose()
      }}
      title={
        item
          ? item.name
          : destination === 'pantry'
            ? 'Something we have'
            : 'Something for the basket'
      }
      description={
        item
          ? 'Adjust the amount or leave a note for whoever’s shopping.'
          : 'Type a name or snap a photo.'
      }
      className="item-editor"
    >
      <form
        className="editor-form"
        onSubmit={(e) => {
          e.preventDefault()
          const product: Product = item ??
            existing ?? {
              id: crypto.randomUUID(),
              name: name.trim(),
              category,
              icon: '🛒',
              ...(canOneOff && oneOff ? { oneOff: true } : {}),
              ...(destination === 'list' && note.trim()
                ? { description: note.trim() }
                : {}),
            }
          if (canKeepNote && keepNote)
            update(
              (s) => setDescription(s, product.id, note),
              `Use this note for ${product.name} next time`,
            )
          if (item && state.aiAdded?.[item.id])
            update((s) => approveAiAdded(s, item.id), `Approve ${item.name}`)
          if (item) {
            action({
              type: 'editItem',
              id: item.id,
              category,
              quantity,
              unit,
              note,
              expected: cleanItem(item),
            })
            // After the edit, so its expected item still matches.
            if (customItem && oneOff !== !!customItem.oneOff) {
              const mark = <T extends Product>(entry: T): T => {
                if (entry.id !== item.id) return entry
                const { oneOff: _, ...rest } = entry
                return (oneOff ? { ...rest, oneOff: true } : rest) as T
              }
              update(
                (s) => ({
                  ...s,
                  customProducts: s.customProducts.map(mark),
                  items: s.items.map(mark),
                }),
                oneOff
                  ? `Make ${item.name} a one-off`
                  : `Keep ${item.name} in our items`,
              )
            }
          } else {
            if (!existing)
              update((s) => ({
                ...s,
                customProducts: [...s.customProducts, product],
                ...(suggestedShelfLife
                  ? {
                      shelfLifeDays: {
                        ...s.shelfLifeDays,
                        [product.id]: suggestedShelfLife,
                      },
                    }
                  : {}),
              }))
            if (destination === 'pantry')
              action({
                type: 'observePantry',
                productId: product.id,
                quantity,
                unit,
                note,
                expiresAt: null,
              })
            else
              action({
                type: 'addItem',
                productId: product.id,
                quantity,
                unit,
                note,
                accumulate: true,
              })
            onAdded?.(product)
            // New items get an icon drawn in the background after saving.
            if (
              !existing &&
              !image &&
              !product.oneOff &&
              session.imageEnabled &&
              status !== 'offline'
            )
              void post('/ai/item-icon', { productId: product.id }).catch(
                () => {},
              )
          }
          if (
            image !== (state.productImages?.[product.id] ?? '') ||
            photos.length
          )
            update((s) => ({
              ...s,
              productImages:
                image !== (s.productImages?.[product.id] ?? '')
                  ? { ...s.productImages, [product.id]: image }
                  : s.productImages,
              itemPhotos: photos.length
                ? {
                    ...s.itemPhotos,
                    [product.id]: [
                      ...(s.itemPhotos?.[product.id] ?? []),
                      ...photos,
                    ].slice(-12),
                  }
                : s.itemPhotos,
            }))
          onClose()
        }}
      >
        {item && state.aiAdded?.[item.id] && (
          <div className="ai-review">
            <Sparkles size={16} />
            <span>Added by AI. Check the name, amount and group.</span>
            <button
              type="button"
              className="chip-button"
              onClick={() => {
                update(
                  (s) => approveAiAdded(s, item.id),
                  `Approve ${item.name}`,
                )
                onClose()
              }}
            >
              <Check size={14} /> Looks right
            </button>
          </div>
        )}
        {!item && (
          <div className="item-name-row">
            <label>
              <span className="sr-only">Item name</span>
              <input
                aria-label="Item name"
                autoFocus={!!initialName}
                required
                value={name}
                onChange={(e) => {
                  setMatchedId(null)
                  setNameSuggestion(null)
                  touch('name', setName)(e.target.value)
                }}
                placeholder={
                  destination === 'pantry'
                    ? 'What do we have?'
                    : 'What do we need?'
                }
                maxLength={80}
              />
            </label>
            <PhotoButton
              label="Add from a photo"
              busy={uploading}
              disabled={busy || status === 'offline'}
              onFile={(file) => void addPhoto(file)}
              onError={setFillError}
            />
          </div>
        )}
        {!item &&
          nameSuggestion &&
          nameSuggestion.typed === typedName &&
          !existing && (
            <div className="name-suggestion" role="status">
              <Sparkles size={15} aria-hidden />
              <span>
                {nameSuggestion.productId
                  ? 'Already in your items: '
                  : 'Call it '}
                <strong>{nameSuggestion.name}</strong>
              </span>
              <button
                type="button"
                className="chip-button"
                onClick={acceptName}
                aria-label={`Use ${nameSuggestion.name}`}
              >
                <Check size={14} /> Use
              </button>
            </div>
          )}
        {!item && (photos.length > 0 || session.aiEnabled) && (
          <div className="item-assist">
            {photos.map((url) => (
              <img key={url} className="item-photo" src={url} alt="" />
            ))}
            {session.aiEnabled && (
              <button
                type="button"
                className="ai-fill-button"
                disabled={
                  (!name.trim() && !photos.length) ||
                  busy ||
                  status === 'offline'
                }
                title="Suggests the name, amount, unit, note and group. New items get an icon in the background after saving. Anything you chose is kept."
                onClick={() => void fillWithAi()}
              >
                {filling ? (
                  <LoaderCircle size={16} className="spin" />
                ) : (
                  <Sparkles size={16} />
                )}
                {filling
                  ? photos.length
                    ? 'Looking at the photo…'
                    : 'Filling in…'
                  : 'Fill in with AI'}
              </button>
            )}
            {session.aiEnabled && (
              <button
                type="button"
                className="ai-fill-button"
                disabled={
                  (!name.trim() && !photos.length) ||
                  busy ||
                  pictureBusy ||
                  status === 'offline'
                }
                title="Closes this dialog; the AI fills in the rest and adds it in the background. Anything you chose is kept."
                onClick={() => void addInBackground()}
              >
                {queueing ? (
                  <LoaderCircle size={16} className="spin" />
                ) : (
                  <Sparkles size={16} />
                )}
                Fill in & add
              </button>
            )}
            {existing && matchedId && (
              <span className="item-match">
                <Check size={14} /> Already in your items
              </span>
            )}
          </div>
        )}
        {fillError && (
          <p className="form-error" role="alert">
            {fillError}
          </p>
        )}
        <div className="amount-row">
          {multipleAmounts ? (
            <NumberInput
              aria-label="Quantity"
              min="0.01"
              step="any"
              required
              value={quantity}
              onValueChange={touch('quantity', setQuantity)}
            />
          ) : (
            <QuantityStepper
              label="Quantity"
              unit={unit}
              required
              value={quantity}
              onValueChange={touch('quantity', setQuantity)}
            />
          )}
          <input
            className="unit-input"
            aria-label="Unit"
            value={unit}
            required
            onChange={(e) => touch('unit', setUnit)(e.target.value)}
            placeholder="unit"
            maxLength={20}
          />
        </div>
        {offerSuggested && (
          <div className="amount-suggestion">
            <p>{suggested.reason}</p>
            <button
              type="button"
              className="chip-button"
              onClick={() => {
                touch('quantity', setQuantity)(suggested.quantity)
                touch('unit', setUnit)(suggested.unit)
              }}
            >
              Use {amountLabel(suggested.quantity, suggested.unit)}
            </button>
          </div>
        )}
        <div className="unit-chips" role="group" aria-label="Common units">
          {quickUnits.map((option) => (
            <button
              key={option}
              type="button"
              className={unit === option ? 'selected' : ''}
              aria-pressed={unit === option}
              onClick={() => touch('unit', setUnit)(option)}
            >
              {option}
            </button>
          ))}
        </div>
        <textarea
          aria-label="A little more detail"
          value={note}
          onChange={(e) => touch('note', setNote)(e.target.value)}
          placeholder="Brand, size or a note (optional)"
          rows={2}
          maxLength={300}
        />
        {canOneOff && (
          <label className="checkbox-label one-off-toggle">
            <input
              type="checkbox"
              checked={oneOff}
              onChange={(e) => setOneOff(e.target.checked)}
            />
            One-off: forget it once it’s bought
          </label>
        )}
        {canKeepNote && (
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={keepNote}
              onChange={(e) => setKeepNote(e.target.checked)}
            />
            {note.trim() ? 'Use this note next time too' : 'No note next time'}
          </label>
        )}
        {item?.mealNames?.length ? (
          <p className="planned-item-info">
            <CalendarDays size={15} />
            <span>
              Needed for {item.mealNames.join(', ')}. Quantities follow your
              plan. Changing the amount overrides it for these meals; removing
              this item skips it.
            </span>
          </p>
        ) : null}
        <details
          className="editor-more"
          open={moreOpen}
          onToggle={(event) => setMoreOpen(event.currentTarget.open)}
        >
          <summary>
            Group & picture
            <span className="editor-more-summary">
              {existing && !item ? existing.category : category}
            </span>
          </summary>
          <div className="editor-more-body">
            <label>
              Group
              <select
                value={!item && existing ? existing.category : category}
                disabled={!!existing && !item}
                onChange={(e) =>
                  touch('group', setCategory)(e.target.value as Category)
                }
              >
                {(groups.length ? groups : categories).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <ImageField
              kind="item"
              scope={
                item?.id || existing?.id
                  ? `item:${item?.id ?? existing?.id}`
                  : ''
              }
              productId={item?.id ?? existing?.id}
              value={image}
              onChange={setImage}
              subject={name}
              onBusyChange={setPictureBusy}
              onGenerated={(url) => {
                const id = item?.id ?? existing?.id
                if (id)
                  update((current) => ({
                    ...current,
                    productImages: { ...current.productImages, [id]: url },
                  }))
              }}
            />
          </div>
        </details>
        <div className="editor-actions">
          {item && (
            <button
              type="button"
              className="text-button danger"
              onClick={() => {
                action({ type: 'removeItem', id: item.id })
                onClose()
              }}
            >
              Remove from list
            </button>
          )}
          <button
            className="primary-button"
            type="submit"
            disabled={pictureBusy || busy}
          >
            <Check size={18} />
            {item
              ? 'Save details'
              : destination === 'pantry'
                ? 'Add to cupboard'
                : 'Add to shopping list'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
