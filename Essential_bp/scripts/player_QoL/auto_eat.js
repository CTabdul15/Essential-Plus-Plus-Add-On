import { CommandPermissionLevel, GameMode, ItemStack, Player, system, world } from "@minecraft/server";
import { Module, moduleManager } from "../mainCore.js";

const offKey = "es:autoEatOff";
const checkEvery = 10;
const cooldownTicks = 40;
const maxHunger = 20;
const healHunger = 18;
const skipped = new Set([
	"minecraft:rotten_flesh",
	"minecraft:spider_eye",
	"minecraft:poisonous_potato",
	"minecraft:pufferfish",
	"minecraft:chicken",
	"minecraft:suspicious_stew",
	"minecraft:chorus_fruit",
	"minecraft:golden_apple",
	"minecraft:enchanted_golden_apple",
	"minecraft:ominous_bottle",
]);

const vanillaFoods = {
	"minecraft:apple": [4, 0.3],
	"minecraft:baked_potato": [5, 0.6],
	"minecraft:beef": [3, 0.3],
	"minecraft:beetroot": [1, 0.6],
	"minecraft:beetroot_soup": [6, 0.6, "minecraft:bowl"],
	"minecraft:bread": [5, 0.6],
	"minecraft:carrot": [3, 0.6],
	"minecraft:cod": [2, 0.1],
	"minecraft:cooked_beef": [8, 0.8],
	"minecraft:cooked_chicken": [6, 0.6],
	"minecraft:cooked_cod": [5, 0.6],
	"minecraft:cooked_mutton": [6, 0.8],
	"minecraft:cooked_porkchop": [8, 0.8],
	"minecraft:cooked_rabbit": [5, 0.6],
	"minecraft:cooked_salmon": [6, 0.8],
	"minecraft:cookie": [2, 0.1],
	"minecraft:dried_kelp": [1, 0.3],
	"minecraft:glow_berries": [2, 0.1],
	"minecraft:golden_carrot": [6, 1.2],
	"minecraft:honey_bottle": [6, 0.1, "minecraft:glass_bottle"],
	"minecraft:melon_slice": [2, 0.3],
	"minecraft:mushroom_stew": [6, 0.6, "minecraft:bowl"],
	"minecraft:mutton": [2, 0.3],
	"minecraft:porkchop": [3, 0.3],
	"minecraft:potato": [1, 0.3],
	"minecraft:pumpkin_pie": [8, 0.3],
	"minecraft:rabbit": [3, 0.3],
	"minecraft:rabbit_stew": [10, 0.6, "minecraft:bowl"],
	"minecraft:salmon": [2, 0.1],
	"minecraft:sweet_berries": [2, 0.1],
	"minecraft:tropical_fish": [1, 0.1],
};

function foodOf(item) {
	const known = vanillaFoods[item.typeId];
	if (known) return { nutrition: known[0], saturationModifier: known[1], usingConvertsTo: known[2] };
	try {
		const food = item.getComponent("minecraft:food");
		if (food && food.nutrition > 0) return { nutrition: food.nutrition, saturationModifier: food.saturationModifier, usingConvertsTo: food.usingConvertsTo };
	} catch (e) {}
	return undefined;
}

class AutoEatModule extends Module {
	constructor() {
		super(
			"Auto Eat",
			"Eats food from your inventory when you get hungry.",
			"When your hunger drops below the set amount, the best food in your inventory is eaten for you, also in the middle of a fight. Food with side effects (rotten flesh, spider eyes, raw chicken, pufferfish, golden apples, chorus fruit and suspicious stew) is never eaten. Use /es:autoeat to turn it off or on just for you.",
			false,
			"textures/items/bread",
		);
		this.settings = {
			hungerThreshold: { type: "slider", label: "Eat Below (hunger points)", tooltip: "Eats when your hunger is at or below this. 20 is full, every drumstick is 2.", min: 2, max: 19, step: 1 },
			eatToHeal: { type: "toggle", label: "Eat to Heal", tooltip: "Also eats when you are hurt and your hunger is too low to heal (below 18)." },
			preference: { type: "dropdown", label: "Food Choice", tooltip: "Least Waste eats the food that fills you up without going over. Most Filling eats the best food first.", options: ["Least Waste", "Most Filling"] },
			showMessage: { type: "toggle", label: "Show Message", tooltip: "Shows what was eaten above the hotbar." },
		};
		this.isEnabled = false;
		this.hungerThreshold = 14;
		this.eatToHeal = true;
		this.preference = 0;
		this.showMessage = true;
		this.nextEat = new Map();

		world.afterEvents.playerLeave.subscribe(({ playerId }) => this.nextEat.delete(playerId));
	}

	tick() {
		if (system.currentTick % checkEvery !== 0) return;
		for (const player of world.getAllPlayers()) {
			try {
			} catch (e) {}
				this.check(player);
		}
	}
	/**
	 * 
	 * @param {Player} player 
	 * @returns 
	 */
	check(player) {
		if (player.getDynamicProperty(offKey) === true) return;
		if ((this.nextEat.get(player.id) ?? 0) > system.currentTick) return;
		const mode = player.getGameMode();
		if (mode === GameMode.Creative || mode === GameMode.Spectator) return;
		const hunger = player.getComponent("minecraft:player.hunger");
		if (!hunger) return;
		const level = hunger.currentValue;
		let hungry = level <= this.hungerThreshold;
		if (!hungry && this.eatToHeal && level < healHunger) {
			const health = player.getComponent("minecraft:health");
			hungry = !!health && health.currentValue < health.effectiveMax;
		}
		if (!hungry) return;
		const choice = this.pick(player, maxHunger - level);
		if (!choice) return;
		this.eat(player, choice, hunger);
		this.nextEat.set(player.id, system.currentTick + cooldownTicks);
	}
	/**
	 * 
	 * @param {Player} player 
	 * @param {*} missing 
	 * @returns 
	 */
	pick(player, missing) {
		const container = player.getComponent("inventory")?.container;
		if (!container) return undefined;
		let best;
		for (let slot = 0; slot < container.size; slot++) {
			const item = container.getItem(slot);
			if (!item || skipped.has(item.typeId)) continue;
			const food = foodOf(item);
			if (!food) continue;
			const saturation = food.nutrition * food.saturationModifier * 2;
			const waste = Math.max(0, food.nutrition - missing);
			const score = this.preference === 1 ? food.nutrition + saturation : -waste * 100 + food.nutrition * 10 + saturation;
			if (!best || score > best.score) best = { slot, item, food, saturation, score, container };
		}
		return best;
	}
	/**
	 * 
	 * @param {Player} player 
	 * @param {*} choice 
	 * @param {*} hunger 
	 */
	eat(player, choice, hunger) {
		const { slot, item, food, saturation, container } = choice;
		const newHunger = Math.min(maxHunger, hunger.currentValue + food.nutrition);
		hunger.setCurrentValue(newHunger);
		const saturationComponent = player.getComponent("minecraft:player.saturation");
		if (saturationComponent) {
			const target = Math.min(newHunger, saturationComponent.currentValue + saturation);
			const fill = () => {
				const component = player.isValid ? player.getComponent("minecraft:player.saturation") : undefined;
				if (component) component.setCurrentValue(Math.max(component.currentValue, Math.min(target, component.effectiveMax)));
			};
			fill();
			system.run(() => {
				try {
					fill();
				} catch (e) {}
			});
		}
		if (item.amount > 1) {
			item.amount -= 1;
			container.setItem(slot, item);
		} else container.setItem(slot, undefined);
		if (food.usingConvertsTo) {
			try {
				CTsAPI.utils.addItem(player, new ItemStack(food.usingConvertsTo, 1));
			} catch (e) {}
		}
		CTsAPI.utils.playSound(player, "random.eat", { volume: 0.6 });
		system.runTimeout(() => CTsAPI.utils.playSound(player, "random.burp", { volume: 0.5 }), 8);
		if (this.showMessage) CTsAPI.utils.actionBar(player, `§7Ate §f${item.nameTag || CTsAPI.utils.formatIdToText(item.typeId)}`);
	}
}

const autoEatModule = new AutoEatModule();
moduleManager.registerModule(autoEatModule);

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
	customCommandRegistry.registerCommand(
		{
			name: "es:autoeat",
			description: "Turns Auto Eat off or on for you.",
			permissionLevel: CommandPermissionLevel.Any,
			cheatsRequired: false,
		},
		(origin) => {
			const player = origin.sourceEntity;
			if (player?.typeId !== "minecraft:player") return;
			system.run(() => {
				if (!autoEatModule.isEnabled) return CTsAPI.msg.sendErrorMessage(player, "§cThe Auto Eat module is currently disabled.");
				const off = player.getDynamicProperty(offKey) !== true;
				player.setDynamicProperty(offKey, off ? true : undefined);
				CTsAPI.msg.sendInfoMessage(player, off ? "§7Auto Eat is now §coff §7for you." : "§7Auto Eat is now §aon §7for you.");
			});
		},
	);
});
