import {
  applyWeek,
  discardWeek,
  groceryChanges,
  linkedWeek,
  stageMeal,
} from '../lib/week-draft'
import { RecipeOptions } from './RecipeOptions'
import { selectedChoices, isLeftover } from '../lib/recipe-options'
import { balancedWeek, rankForDay } from '../lib/recipe-ranking'
import { NumberInput } from './NumberInput'
import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ChevronLeft,
  ChevronRight,
  Clock3,
  Plus,
  RefreshCw,
  Check,
  ArrowUpRight,
} from 'lucide-react'
import { useApp } from '../lib/state'
import type { Recipe } from '../lib/data'
import { dateKey, mondayOfWeek, householdDate } from '../lib/shopping'
import { EmptyState, Modal } from './ui'
import { FoodIcon } from './FoodIcon'

export function Week() {
  const { state: saved, update, action, allRecipes } = useApp()
  const planningRecipes = allRecipes.filter(
    (recipe) => recipe.mealPlanEligible !== false,
  )
  const now = householdDate(saved.preferences?.timeZone)
  const [link, setLink] = useState(() =>
    typeof window === 'undefined' ? '' : window.location.hash,
  )
  const [offset, setOffset] = useState(() =>
    link.startsWith('#meals=' + dateKey(mondayOfWeek(now, 1)) + ',') ? 1 : 0,
  )
  const [review, setReview] = useState(false)
  const [pickDay, setPickDay] = useState<Date | null>(null)
  const [suggestOpen, setSuggestOpen] = useState(false)
  const [rotation, setRotation] = useState(0)
  const [feedbackDay, setFeedbackDay] = useState<string | null>(null)
  const [consume, setConsume] = useState(true)
  const [rating, setRating] = useState(4)
  const [message, setMessage] = useState('')
  const monday = mondayOfWeek(now, offset)
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday)
    d.setDate(d.getDate() + i)
    return d
  })
  const keys = days.map(dateKey)
  const pending = keys.filter((day) => saved.draftMeals?.[day])
  const state = applyWeek(saved, keys)
  const linked = linkedWeek(link, keys, planningRecipes, saved, dateKey(now))
  const changes = review ? groceryChanges(saved, state) : []
  const portions = state.preferences?.servings ?? 4
  function editDay(
    day: string,
    recipeId: string,
    servings = portions,
    choices: Record<string, string> = {},
  ) {
    update(
      (s) => stageMeal(s, day, { options: { recipeId, choices }, servings }),
      'Edit draft lunch',
    )
  }
  const previousKey = pickDay
    ? keys[keys.indexOf(dateKey(pickDay)) - 1]
    : undefined
  const previousMeal = previousKey
    ? planningRecipes.find((r) => r.id === state.plan[previousKey])
    : undefined
  const shortDate = (d: Date) =>
    d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  const proposed = balancedWeek(allRecipes, state, days.map(dateKey), rotation)
  const ranked = proposed.filter(Boolean)
  const pickEntries = rankForDay(
    planningRecipes,
    state,
    dateKey(pickDay ?? now),
  )
  const pickRecipes = pickEntries.map((entry) => entry.recipe)
  function notify(text: string) {
    setMessage(text)
    setTimeout(() => setMessage(''), 4000)
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>
            What’s for lunch<span className="heading-dot">?</span>
          </h1>
        </div>
        <span className="week-heading-art">
          <FoodIcon value="🍋" />
        </span>
      </div>
      <div className="week-toolbar">
        <div className="week-switch">
          <button
            className="icon-button"
            aria-label="Previous week"
            disabled={offset === 0}
            onClick={() => setOffset(0)}
          >
            <ChevronLeft size={20} />
          </button>
          <div>
            <strong>{offset === 0 ? 'This week' : 'Next week'}</strong>
            <span>
              {shortDate(monday)} – {shortDate(days[6])}
            </span>
          </div>
          <button
            className="icon-button"
            aria-label="Next week"
            disabled={offset === 1}
            onClick={() => setOffset(1)}
          >
            <ChevronRight size={20} />
          </button>
        </div>
        <button
          className="secondary-button suggest-button"
          onClick={() => setSuggestOpen(true)}
        >
          <RefreshCw size={17} />
          Suggest lunches
        </button>
      </div>
      {linked.length > 0 && (
        <section className="draft-bar">
          <div>
            <strong>Suggested week · {linked.length} open days</strong>
            {linked.map(({ day, recipe, meal }) => (
              <p key={day}>
                {shortDate(days[keys.indexOf(day)])} ·{' '}
                {'leftoverFrom' in meal.options ? 'Leftovers · ' : ''}
                {recipe.name} · {meal.servings} servings
              </p>
            ))}
          </div>
          <button
            className="secondary-button"
            onClick={() => {
              update(
                (s) => linked.reduce((v, e) => stageMeal(v, e.day, e.meal), s),
                'Draft suggested week',
              )
              setLink('')
            }}
          >
            Use as draft
          </button>
        </section>
      )}
      <div className="draft-bar">
        <div>
          <strong>{pending.length ? 'Shared draft' : 'Plan together'}</strong>
          <p>
            {pending.length
              ? 'Your shopping list hasn’t changed.'
              : 'Review changes before they reach the shopping list.'}
          </p>
        </div>
        {!!pending.length && (
          <button className="primary-button" onClick={() => setReview(true)}>
            Review groceries
          </button>
        )}
      </div>
      <Modal
        open={review}
        onOpenChange={setReview}
        title="Review groceries"
        description="New totals for this week’s changes, including other approved meals, items already listed and cupboard stock."
      >
        <div className="grocery-preview">
          {pending.map((day) => (
            <strong key={day}>
              {shortDate(days[keys.indexOf(day)])} ·{' '}
              {state.planOptions?.[day]?.leftoverFrom ? 'Leftovers · ' : ''}
              {allRecipes.find((r) => r.id === state.plan[day])?.name ??
                'Open day'}
            </strong>
          ))}
          {!changes.length && <p>No grocery changes needed.</p>}
          {changes.map((item) => (
            <div key={item.id}>
              <span>
                {item.name}
                <small>{item.note}</small>
              </span>
              <b>
                {item.from ? item.from + ' → ' : '+ '}
                {item.to ?? 'Remove'}
              </b>
            </div>
          ))}
        </div>
        <div className="modal-actions">
          <button
            className="text-button"
            onClick={() => {
              update((s) => discardWeek(s, keys), 'Discard week draft')
              setReview(false)
            }}
          >
            Discard draft
          </button>
          <button
            className="primary-button"
            disabled={!pending.length}
            onClick={() => {
              update((s) => applyWeek(s, keys), 'Approve week')
              setReview(false)
              notify('Week approved. Shopping list up to date.')
            }}
          >
            {changes.length ? 'Update shopping list' : 'Approve week'}
          </button>
        </div>
      </Modal>
      <div className="week-grid">
        {days.map((day, index) => {
          const key = dateKey(day)
          const recipe = allRecipes.find((r) => r.id === state.plan[key])
          const extra = Object.keys(state.planOptions ?? {}).some(
            (d) => state.planOptions?.[d]?.leftoverFrom === key,
          )
          const isToday = key === dateKey(now)
          const isPast = key < dateKey(now)
          return (
            <motion.section
              layout
              key={key}
              className={`day-card ${isToday ? 'is-today' : ''} ${isPast ? 'is-past' : ''} ${!recipe ? 'unplanned' : ''}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.035 }}
            >
              <div className="day-heading">
                <div>
                  <span>
                    {day
                      .toLocaleDateString('en-GB', { weekday: 'short' })
                      .toUpperCase()}
                  </span>
                  <strong>{day.getDate()}</strong>
                </div>
                {isToday ? (
                  <span className="today-pill">Today</span>
                ) : (
                  <span className="day-lunch-label">
                    {saved.draftMeals?.[key] ? 'DRAFT' : 'LUNCH'}
                  </span>
                )}
              </div>
              {recipe ? (
                <button
                  className="planned-meal"
                  onClick={() => setPickDay(day)}
                  aria-label={`Change ${day.toLocaleDateString('en-GB', { weekday: 'long' })} lunch: ${recipe.name}`}
                >
                  <div className="planned-image">
                    <img src={recipe.image} alt={recipe.name} />
                    <span className="meal-change">
                      <RefreshCw size={15} />
                    </span>
                  </div>
                  <div className="planned-body">
                    <span
                      className={`recipe-tag ${recipe.tag === 'Vegetarian' ? 'vegetarian' : ''}`}
                    >
                      {recipe.tag}
                    </span>
                    <h3>
                      {isLeftover(state, key, recipe) ? 'Leftovers · ' : ''}
                      {recipe.name}
                    </h3>
                    <span className="meal-time">
                      <Clock3 size={14} />
                      {isLeftover(state, key, recipe)
                        ? 'Reheat'
                        : extra
                          ? 'Double batch'
                          : recipe.minutes + ' min'}{' '}
                      <span>·</span>{' '}
                      {state.servings?.[key] ??
                        state.preferences?.servings ??
                        recipe.servings}{' '}
                      servings
                    </span>
                  </div>
                </button>
              ) : (
                <button
                  className="unplanned-button"
                  onClick={() => setPickDay(day)}
                  aria-label={`Plan ${day.toLocaleDateString('en-GB', { weekday: 'long' })} lunch`}
                >
                  <span className="unplanned-icon">
                    <Plus size={23} />
                  </span>
                  <strong>No lunch planned</strong>
                  <span>Pick something tasty</span>
                </button>
              )}
              {recipe &&
                (!!recipe.optionGroups?.length ||
                  isLeftover(state, key, recipe)) && (
                  <details className="planned-options">
                    <summary>
                      {isLeftover(state, key, recipe)
                        ? 'Leftovers · meal options'
                        : 'Meal options'}
                    </summary>
                    {isLeftover(state, key, recipe) && (
                      <p className="quiet-label">
                        Use the saved extra batch from the previous day. No
                        ingredients are added twice.
                      </p>
                    )}
                    {!isLeftover(state, key, recipe) && (
                      <RecipeOptions
                        recipe={recipe}
                        value={selectedChoices(state, key, recipe)}
                        disabled={!!state.mealFeedback?.[key]}
                        onChange={(choices) =>
                          editDay(
                            key,
                            recipe.id,
                            state.servings?.[key] ?? portions,
                            choices,
                          )
                        }
                      />
                    )}
                  </details>
                )}
              {recipe && (
                <div className="meal-feedback">
                  <label>
                    Servings
                    <NumberInput
                      aria-label={`Servings for ${day.toLocaleDateString('en-GB', { weekday: 'long' })}`}

                      min={1}
                      max={100}
                      value={
                        state.servings?.[key] ??
                        state.preferences?.servings ??
                        recipe.servings
                      }
                      disabled={
                        !!state.mealFeedback?.[key] ||
                        isLeftover(state, key, recipe) ||
                        extra
                      }
                      revertInvalidOnBlur
                      onValueChange={(value) => {
                        if (value >= 1 && value <= 100)
                          editDay(
                            key,
                            recipe.id,
                            value,
                            selectedChoices(state, key, recipe),
                          )
                      }}
                    />
                  </label>
                  <button
                    className="text-button"
                    onClick={() => setFeedbackDay(key)}
                    disabled={
                      !!saved.draftMeals?.[key] ||
                      (!!state.mealFeedback?.[key] &&
                        !state.mealFeedback[key].automatic)
                    }
                    title={
                      state.mealFeedback?.[key]?.automatic
                        ? 'Ingredients were used from the cupboard. Tap to rate it or mark it skipped.'
                        : undefined
                    }
                  >
                    {state.mealFeedback?.[key]?.automatic
                      ? 'Made · rate or change'
                      : (state.mealFeedback?.[key]?.status ??
                        'Cooked / skipped')}
                  </button>
                </div>
              )}
            </motion.section>
          )
        })}
      </div>
      <p className="meal-plan-sync-note">
        <Check size={15} />
        Only approved meals contribute to the shopping list.
      </p>
      <Modal
        open={!!pickDay}
        onOpenChange={(v) => {
          if (!v) setPickDay(null)
        }}
        title={`Lunch for ${pickDay?.toLocaleDateString('en-GB', { weekday: 'long' }) ?? 'today'}`}
        description="Something quick, something cozy, something everyone loves."
      >
        {previousKey &&
          previousMeal &&
          previousKey >= dateKey(now) &&
          portions <= 50 &&
          !state.mealFeedback?.[previousKey] &&
          !isLeftover(state, previousKey, previousMeal) &&
          pickDay && (
            <button
              className="secondary-button"
              onClick={() => {
                const day = dateKey(pickDay)
                const options = {
                  recipeId: previousMeal.id,
                  choices: selectedChoices(state, previousKey, previousMeal),
                }
                update(
                  (s) =>
                    stageMeal(
                      stageMeal(s, previousKey, {
                        options,
                        servings: Math.max(
                          portions * 2,
                          state.servings?.[previousKey] ?? 0,
                        ),
                      }),
                      day,
                      {
                        options: { ...options, leftoverFrom: previousKey },
                        servings: portions,
                      },
                    ),
                  'Plan leftovers',
                )
                setPickDay(null)
              }}
            >
              Use leftovers · {previousMeal.name} (cook extra the day before)
            </button>
          )}
        <div className="recipe-picker">
          {pickRecipes.map((recipe) => (
            <button
              key={recipe.id}
              onClick={() => {
                if (pickDay)
                  editDay(
                    dateKey(pickDay),
                    recipe.id,
                    recipe.id === state.plan[dateKey(pickDay)] &&
                      !isLeftover(state, dateKey(pickDay), recipe)
                      ? (state.servings?.[dateKey(pickDay)] ?? portions)
                      : portions,
                  )
                setPickDay(null)
              }}
            >
              <img src={recipe.image} alt="" />
              <span>
                <strong>{recipe.name}</strong>
                <small>
                  {recipe.minutes} min · {recipe.variantLabel || recipe.tag} ·{' '}
                  {
                    rankForDay(
                      planningRecipes,
                      state,
                      dateKey(pickDay ?? now),
                    ).find((r) => r.recipe.id === recipe.id)?.reasons[0]
                  }
                </small>
              </span>
              <ArrowUpRight size={18} />
            </button>
          ))}
          {!pickRecipes.length && (
            <p>
              No recipes included in meal planning. Enable a recipe in its
              editor to add it here.
            </p>
          )}
        </div>
        {pickDay && state.plan[dateKey(pickDay)] && (
          <button
            className="text-button"
            onClick={() => {
              editDay(dateKey(pickDay), '')
              setPickDay(null)
            }}
          >
            Leave this day open
          </button>
        )}
      </Modal>
      <Modal
        open={suggestOpen}
        onOpenChange={setSuggestOpen}
        title="A tasty starting point"
        description="Fills open days with fish, vegetarian and familiar meals, considering kid approval, ingredients and intentional leftovers. Existing lunches stay. These are variety suggestions, not a nutrient calculation."
      >
        {ranked.length ? (
          <>
            <div className="plan-suggestions">
              {proposed.map((suggestion, i) => (
                <div key={i}>
                  <span>
                    {days[i].toLocaleDateString('en-GB', { weekday: 'short' })}
                  </span>
                  {suggestion ? (
                    <>
                      <img src={suggestion.recipe.image} alt="" />
                      <div className="plan-suggestion-details">
                        <strong>
                          {suggestion.leftoverFrom ? 'Leftovers: ' : ''}
                          {suggestion.recipe.name}
                        </strong>
                        <small>
                          {suggestion.reasons.slice(0, 2).join(' · ')} ·{' '}
                          {suggestion.servings} servings
                        </small>
                      </div>
                    </>
                  ) : (
                    <>
                      <img src="/images/recipe-placeholder.svg" alt="" />
                      <div className="plan-suggestion-details">
                        <strong>Leave this day open</strong>
                        <small>Past lunches stay unchanged.</small>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
            <div className="modal-actions">
              <button
                className="secondary-button"
                onClick={() => setRotation((r) => r + 1)}
              >
                <RefreshCw size={16} />
                Mix it up
              </button>
              <button
                className="primary-button"
                onClick={() => {
                  update((s) => {
                    const draftMeals = { ...s.draftMeals }
                    proposed.forEach((entry, i) => {
                      const day = keys[i]
                      if (!entry || entry.existing || day < dateKey(now)) return
                      draftMeals[day] = {
                        servings: entry.servings,
                        options: {
                          recipeId: entry.recipe.id,
                          choices: {},
                          ...(entry.leftoverFrom
                            ? { leftoverFrom: entry.leftoverFrom }
                            : {}),
                        },
                      }
                    })
                    return { ...s, draftMeals }
                  }, 'Fill open lunches')
                  setSuggestOpen(false)
                  notify('Draft saved. Review groceries when ready.')
                }}
              >
                <Check size={17} />
                Use as draft
              </button>
            </div>
          </>
        ) : (
          <EmptyState
            icon="📖"
            title="Start with a recipe"
            text="Add recipes and enable Include in meal planning in their editor to get lunch suggestions."
          />
        )}
      </Modal>
      <Modal
        open={!!feedbackDay}
        onOpenChange={(v) => {
          if (!v) setFeedbackDay(null)
        }}
        title="How was lunch?"
        description="Cooking feedback helps future suggestions. Confirm whether to reduce estimated pantry ingredients."
      >
        <div className="editor-form">
          {feedbackDay && state.mealFeedback?.[feedbackDay]?.automatic ? (
            <p className="quiet-label">
              Its ingredients were already used from the cupboard. Skipping puts
              them back.
            </p>
          ) : (
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={consume}
                onChange={(e) => setConsume(e.target.checked)}
              />
              Used pantry ingredients
            </label>
          )}
          <label>
            Family rating
            <select
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
            >
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n} / 5
                </option>
              ))}
            </select>
          </label>
          <div className="modal-actions">
            {['cooked', 'skipped'].map((status) => (
              <button
                className="secondary-button"
                key={status}
                onClick={() => {
                  if (feedbackDay)
                    action({
                      type: 'mealFeedback',
                      day: feedbackDay,
                      recipeId: state.plan[feedbackDay],
                      status,
                      consume: status === 'cooked' && consume,
                      rating: status === 'cooked' ? rating : null,
                    })
                  setFeedbackDay(null)
                }}
              >
                {status === 'cooked' ? 'We cooked it' : 'Skipped this meal'}
              </button>
            ))}
          </div>
        </div>
      </Modal>
      <AnimatePresence>
        {message && (
          <motion.div
            className="toast"
            role="status"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            <Check size={18} />
            {message}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
