
import * as fs from 'fs';

import { version } from "../constants.ts"
import { ID_TO_PLANNER_NAME, planner_name_to_id, short_name } from './action_helpers.ts';

import mcd from "minecraft-data"
const mcData = mcd(version)
import type { Recipe as MCRecipe, RecipeItem } from 'minecraft-data'
import prismarineRecipe from 'prismarine-recipe'
const { Recipe } = prismarineRecipe(mcData)


// ===============================
export const DOMAIN_FILE_JSON = 'domain.json'

const TAG_PARAM_PATTERN = /[a-z]\d+/

// ===============================
class ValuedExpr {
    poly_id: string;
}
class Identifier extends ValuedExpr {
    name: string;
}
class IdentifierParam extends Identifier {
    poly_id = "IdentifierParam"
    name: string;
}
class IdentifierConst extends Identifier {
    poly_id = "IdentifierConst"
    name: string;
}

class Param {
    name: string;
    type: string;
}

class LogicalExpr {
    poly_id: string;
}

class FactExpr extends LogicalExpr {
    poly_id = "FactExpr";
    negated: boolean;
    predicate_name: string;
    args: ValuedExpr[];
}

class Action {
    poly_id = "Action";
    action_name: string;
    params: Param[];
    precondition: LogicalExpr[];
    postcondition: LogicalExpr[];
    annotation: string;
}

// ===============================
class Rec {
    result: RecipeItem;
    inShape: Array<Array<RecipeItem>>;
    outShape: Array<Array<RecipeItem>>;
    ingredients: Array<RecipeItem>;
    delta: Array<RecipeItem>;
    requiresTable: boolean;
}

function crafting_actions(actions: Action[]): Action[] {
    return actions.filter((action: Action) => action.action_name.startsWith("recipe_"));
}

function is_has_item_fact(cond: LogicalExpr): boolean {
    if (cond.poly_id !== "FactExpr") return false;
    let fact = cond as FactExpr;
    if (fact.negated) return false;
    if (fact.predicate_name !== "has_item") return false;
    let item_arg = fact.args[0] as IdentifierConst;
    if (item_arg.poly_id !== "IdentifierConst") return false;
    return true;
}

function contains_has_item_fact(exprs: LogicalExpr[], item_name: string): boolean {
    return exprs.some((cond: LogicalExpr) => {
        if (!is_has_item_fact(cond)) return false;
        let fact = cond as FactExpr;
        let item_arg = fact.args[0] as IdentifierConst;
        return item_arg.name === item_name;
    })
}

// function crafting_action_uses_items(action: Action, item_names: string[]): boolean {
//     return item_names.every(
//         (item_name: string) => ((!item_name) || contains_has_item_fact(action.precondition, item_name)) || console.log(action.action_name, "don't use", item_name)
//     );
// }
function crafting_action_ingredients(action: Action): string[] {
    return action.precondition
        .filter(is_has_item_fact)
        .map((fact: FactExpr) => {
            let item_arg = fact.args[0] as Identifier;
            return item_arg.name}
        )
}

function crafting_action_result_item(action: Action): string {
    for (const cond of action.postcondition) {
        if (!is_has_item_fact(cond)) continue;

        let fact = cond as FactExpr;
        let item_arg = fact.args[0] as IdentifierConst;
        return item_arg.name;
    }
    return "";
}

export function recipe_ingredients(recipe: Rec): string[] {
    // returns planner names (with i_)
    if (recipe.inShape) {
        return recipe.inShape
            .flat()
            .filter((item: RecipeItem) => item !== null)
            .filter((item: RecipeItem) => item.id !== -1) //what exactly does id == -1  mean?
            .map((item) => item.id as number)
            .map((id) => ID_TO_PLANNER_NAME.get(id) ?? "")
        }
    return recipe.ingredients
        .filter((item: RecipeItem) => item.id !== -1) //what exactly does id == -1  mean?
        .map((item) => item.id as number)
        .map((id) => ID_TO_PLANNER_NAME.get(id) ?? "")
}


// ===============================
let domain_str = fs.readFileSync(DOMAIN_FILE_JSON,'utf8');
let domain_obj = JSON.parse(domain_str);

let top_level_elements = domain_obj.top_level_elements
let actions = top_level_elements.filter(
    (e: any) => e.poly_id === "Action") as Action[];

let c_actions = crafting_actions(actions);


// recipe_name -> Mineflayer recipe variations of recipe_name (for tags)
export const ACTION_RECIPE = new Map<string, Rec[]>(
    c_actions.map((action: Action) => {
        const action_ingredients = crafting_action_ingredients(action).filter(
            ing => !TAG_PARAM_PATTERN.test(ing))
        const action_result = crafting_action_result_item(action);
        const result_id = planner_name_to_id(action_result);
        const recipes = Recipe.find(result_id, null);

        if (!recipes || recipes.length === 0)
            return [action.action_name, null];

        const matching_recipes = recipes.filter(
            (recipe: Rec) => {
            const rec_ingredients = recipe_ingredients(recipe);
            return action_ingredients.every(item => rec_ingredients.includes(item))
        })
        
        return [
            action.action_name,
            matching_recipes]
    })
)

export function get_recipe(recipe_name: string, items: string[] | null = null): Rec | null {
    // items: special items that appear as recipe parameters in planning
    // (to facilitate recipes with item tags)
    // If no recipe is found, return null
    let recs = ACTION_RECIPE.get(recipe_name)

    // If items specified:
    //  recipe variations that include the parameter items
    let viable_recs = items === null ? recs : recs.filter(
        rec => items.every(
            it => {
                // every parameter item appears in the recipe
                console.log(`Rec ${rec.result.toString()} has ingredients: [${recipe_ingredients(rec)}]`)
                return recipe_ingredients(rec).includes(it)}))
    
    if (viable_recs.length === 0) return null;
    if (viable_recs.length !== 1)
        console.log(`found multiple recipe variations for ${recipe_name} with items ${items}`);

    return recs[0];
}

console.log("Fur", ACTION_RECIPE.get("recipe_clock"))
// console.log(Recipe.find(17, null))
// console.log(Recipe.find(17, null)[0].ingredients)
// console.log(recipe_ingredients(Recipe.find(17, null)[0]))
// console.log(ID_TO_PLANNER_NAME.get(17))
// console.log(ID_TO_PLANNER_NAME.get(39))
// console.log(ID_TO_PLANNER_NAME.get(394))

// ACTION_RECIPE.forEach((recipes: Rec[], action_name: string) => {
//     if (recipes === null) {
//         console.log(`Unhandled recipe ${action_name}!`)
//         return
//     }
//     if (recipes.length === 0) {
//         console.log(`Overlooked recipe variations for ${action_name}!`)
//         return
//     }
//     if (recipes.some(rec => recipe_ingredients(rec).includes(""))) {
//         console.log(`Uncorrectly handled recipe ${action_name}!`)
//     }
// })

