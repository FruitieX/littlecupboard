import { describe, it, expect } from 'vitest'
import { initialState, recipes, type AppState } from './data'
import { getShoppingItems } from './meal-shopping'
import {
  applyWeek,
  discardWeek,
  groceryChanges,
  linkedWeek,
  stageMeal,
} from './week-draft'
import { dateKey, householdDate, mondayOfWeek } from './shopping'
import { forOccasion } from './recipe-tags'
import { diffState } from './sync'

const base: AppState = {
  ...initialState(),
  items: [],
  plan: {},
  servings: {},
  planOptions: {},
  recipeBook: recipes,
  planCoverage: {},
}
const today = householdDate(base.preferences?.timeZone)
const days = Array.from({ length: 7 }, (_, i) => {
  const d = mondayOfWeek(today, 1)
  d.setDate(d.getDate() + i)
  return dateKey(d)
})
const [mon, tue] = days
const url =
  '#meals=' + mon + ',green-pasta,~,salmon-bowl,~,green-pasta,~,salmon-bowl'
const linked = linkedWeek(url, days, recipes, base, dateKey(today))
const draft = linked.reduce((state, e) => stageMeal(state, e.day, e.meal), base)
describe('weekly drafts', () => {
  it('shares picks without changing shopping, then shops only the four cooking days', () => {
    expect(linked).toHaveLength(7)
    const changes = diffState(base, draft)
    expect(changes).toHaveLength(7)
    expect(changes.every((c) => c.collection === 'draftMeals')).toBe(true)
    expect(getShoppingItems(draft)).toEqual([])
    expect(getShoppingItems(discardWeek(draft, days))).toEqual([])
    const approved = applyWeek(draft, days)
    expect(approved.planOptions?.[tue]?.leftoverFrom).toBe(mon)
    expect(approved.servings?.[mon]).toBe(8)
    expect(
      getShoppingItems(approved).find((i) => i.id === 'pasta')?.quantity,
    ).toBe(1600)
    expect(groceryChanges(draft, approved).length).toBeGreaterThan(0)
    expect(groceryChanges(approved, applyWeek(approved, days))).toEqual([])
  })
  it('preserves approved groceries during replacement and releases extra portions on approval', () => {
    const approved = applyWeek(draft, days)
    const changed = stageMeal(approved, tue, {
      options: { recipeId: '', choices: {} },
      servings: 4,
    })
    expect(getShoppingItems(changed)).toEqual(getShoppingItems(approved))
    const next = applyWeek(changed, days)
    expect(next.servings?.[mon]).toBe(4)
    expect(next.plan[tue]).toBeUndefined()
    expect(next.plan[mon]).toBe('green-pasta')
    expect(applyWeek(changed, [days[3]]).draftMeals?.[tue]).toBeDefined()
  })
  it('skips occupied days and never creates an orphan leftover from a link', () => {
    expect(
      linkedWeek(
        url,
        days,
        recipes,
        { ...base, plan: { [mon]: 'salmon-bowl' } },
        mon,
      ).map((x) => x.day),
    ).toEqual(days.slice(2))
    expect(linkedWeek(url, days, recipes, draft, mon)).toEqual([])
  })
})
it('keeps tagged snacks out of mains and includes quick dinners at lunch', () => {
  const snack = { ...recipes[0], tag: 'Snack', mealPlanEligible: false }
  expect(forOccasion(snack, 'Snack')).toBe(true)
  expect(forOccasion(snack, 'Lunch')).toBe(false)
  expect(
    forOccasion({ ...recipes[0], tag: 'Dinner', minutes: 20 }, 'Lunch'),
  ).toBe(true)
  expect(
    forOccasion({ ...recipes[0], tag: 'Dinner', minutes: 40 }, 'Lunch'),
  ).toBe(false)
})
