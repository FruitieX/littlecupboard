import type { AppState, Recipe } from './data'
import type { DraftMeal } from './api/DraftMeal'
import { getShoppingItems, shoppingQuantity } from './meal-shopping'
import { dateKey } from './shopping'

export function discardWeek(s: AppState, days: string[]) {
  const draftMeals = { ...s.draftMeals }
  for (const day of days) delete draftMeals[day]
  return { ...s, draftMeals }
}

// Only materialize the displayed week. Shopping, cupboard and feedback keep
// reading the approved plan until this same projection is accepted.
export function applyWeek(s: AppState, days: string[]): AppState {
  const plan = { ...s.plan },
    servings = { ...s.servings },
    planOptions = { ...s.planOptions },
    mealFeedback = { ...s.mealFeedback }
  for (const day of days) {
    const draft = s.draftMeals?.[day]
    if (!draft) continue
    const id = draft.options.recipeId
    if (id !== plan[day]) delete mealFeedback[day]
    if (id) {
      plan[day] = id
      servings[day] = draft.servings
      planOptions[day] = draft.options
    } else {
      delete plan[day]
      delete servings[day]
      delete planOptions[day]
    }
  }
  for (const [day, options] of Object.entries(planOptions)) {
    const source = options.leftoverFrom
    if (
      source &&
      days.includes(source) &&
      s.draftMeals?.[source] &&
      plan[source] !== plan[day]
    ) {
      // Removing a batch also removes the dependent lunch, never silently
      // turning it into a second grocery order.
      delete plan[day]
      delete planOptions[day]
      delete servings[day]
    }
  }
  return { ...discardWeek(s, days), plan, servings, planOptions, mealFeedback }
}

export function stageMeal(s: AppState, day: string, meal: DraftMeal): AppState {
  const draftMeals = { ...s.draftMeals, [day]: meal }
  const portions = s.preferences?.servings ?? 4
  const previous = (s.draftMeals?.[day]?.options ?? s.planOptions?.[day])
    ?.leftoverFrom
  if (
    previous &&
    previous !== meal.options.leftoverFrom &&
    new Date(day + 'T12:00').getDay() !== 1 &&
    !s.mealFeedback?.[previous]
  ) {
    const source = draftMeals[previous]?.options ?? s.planOptions?.[previous]
    const count = draftMeals[previous]?.servings ?? s.servings?.[previous]
    if (source && count)
      draftMeals[previous] = {
        options: source,
        servings: Math.max(
          portions,
          count -
            (s.draftMeals?.[day]?.servings ?? s.servings?.[day] ?? portions),
        ),
      }
  }
  const next = new Date(day + 'T12:00')
  next.setDate(next.getDate() + 1)
  const tomorrow = dateKey(next)
  const dependent = draftMeals[tomorrow]?.options ?? s.planOptions?.[tomorrow]
  if (
    next.getDay() !== 1 &&
    dependent?.leftoverFrom === day &&
    (dependent.recipeId !== meal.options.recipeId ||
      !!meal.options.leftoverFrom)
  ) {
    if (s.plan[tomorrow])
      draftMeals[tomorrow] = {
        options: { recipeId: '', choices: {} },
        servings: portions,
      }
    else delete draftMeals[tomorrow]
  }
  if (!meal.options.recipeId && !s.plan[day]) delete draftMeals[day]
  return { ...s, draftMeals }
}

export function groceryChanges(before: AppState, after: AppState) {
  const active = (state: AppState) =>
    new Map(
      getShoppingItems(state)
        .filter((i) => !i.checked)
        .map((i) => [i.id, i]),
    )
  const old = active(before),
    next = active(after)
  return [...new Set([...next.keys(), ...old.keys()])].flatMap((id) => {
    const a = old.get(id),
      b = next.get(id)
    const from = a && shoppingQuantity(a),
      to = b && shoppingQuantity(b)
    if (from === to && a?.note === b?.note) return []
    return [{ id, name: (b ?? a)!.name, from, to, note: b?.note }]
  })
}

// Links are previews only. Resolve IDs against this household and skip occupied
// days, including the second half of a batch when its source is unavailable.
export function linkedWeek(
  hash: string,
  days: string[],
  recipes: Recipe[],
  state: AppState,
  today: string,
) {
  const [start, ...ids] = hash.replace(/^#meals=/, '').split(',')
  if (start !== days[0] || ids.length !== 7) return []
  const portions = state.preferences?.servings ?? 4
  const open = (day: string) =>
    day >= today && !state.plan[day] && !state.draftMeals?.[day]
  return days.flatMap((day, i) => {
    const recipe = recipes.find(
      (r) => r.id === ids[i] && r.mealPlanEligible !== false,
    )
    if (!recipe || !open(day)) return []
    const extra = ids[i + 1] === '~' && open(days[i + 1]) && portions <= 50
    const batch = {
      day,
      recipe,
      meal: {
        options: { recipeId: recipe.id, choices: {} },
        servings: extra ? 2 * portions : portions,
      },
    }
    return extra
      ? [
          batch,
          {
            day: days[i + 1],
            recipe,
            meal: {
              options: { recipeId: recipe.id, choices: {}, leftoverFrom: day },
              servings: portions,
            },
          },
        ]
      : [batch]
  })
}
