import { CommandPermissionLevel, ItemStack, system, world } from "@minecraft/server";
import { MessageFormData } from "@minecraft/server-ui";
import { Module, moduleManager } from "../mainCore.js";
import { showTabbed } from "../ui/essential_ui.js";
import { showToast } from "../ui/hud_channel.js";

const questsKey = "es:quests";
const offersPerVillager = 3;
const offersPerMaster = 5;
const masterId = "es:quest_master";
const masterName = "§eQuest Master";

const stats = () => moduleManager.modules.get("Stats");

const professions = {
	1: "Farmer",
	2: "Fisherman",
	3: "Shepherd",
	4: "Fletcher",
	5: "Librarian",
	6: "Cartographer",
	7: "Cleric",
	8: "Armorer",
	9: "Weaponsmith",
	10: "Toolsmith",
	11: "Butcher",
	12: "Leatherworker",
	13: "Mason",
};

const groups = {
	zombie: { name: "Zombies", ids: ["zombie", "husk", "drowned", "zombie_villager", "zombie_villager_v2"] },
	skeleton: { name: "Skeletons", ids: ["skeleton", "stray", "bogged"] },
	creeper: { name: "Creepers", ids: ["creeper"] },
	spider: { name: "Spiders", ids: ["spider", "cave_spider"] },
	iron_ore: { name: "Iron Ore", ids: ["iron_ore", "deepslate_iron_ore"] },
	coal_ore: { name: "Coal Ore", ids: ["coal_ore", "deepslate_coal_ore"] },
	stone: { name: "Stone", ids: ["stone"] },
	deepslate: { name: "Deepslate", ids: ["deepslate"] },
	logs: { name: "Logs", ids: [], test: (id) => /(_log|_stem)$/.test(id) },
};

const pools = {
	1: [["collect", "wheat", 20, 40, 0.1], ["collect", "carrot", 16, 32, 0.12], ["collect", "potato", 16, 32, 0.12], ["collect", "beetroot", 12, 24, 0.15], ["collect", "pumpkin", 4, 8, 0.5], ["collect", "melon_slice", 16, 32, 0.1]],
	2: [["collect", "cod", 6, 12, 0.4], ["collect", "salmon", 4, 8, 0.5], ["collect", "string", 8, 16, 0.25]],
	3: [["collect", "wool", 12, 24, 0.2], ["collect", "white_dye", 4, 8, 0.4]],
	4: [["collect", "stick", 24, 48, 0.06], ["collect", "flint", 8, 16, 0.25], ["collect", "feather", 8, 16, 0.25], ["kill", "skeleton", 5, 10, 0.5]],
	5: [["collect", "paper", 16, 32, 0.12], ["collect", "book", 4, 8, 0.6], ["collect", "ink_sac", 4, 8, 0.4], ["travel", "", 500, 1500, 0.006]],
	6: [["travel", "", 1000, 3000, 0.004], ["collect", "paper", 12, 24, 0.15], ["collect", "compass", 1, 1, 4]],
	7: [["kill", "zombie", 8, 16, 0.4], ["kill", "skeleton", 8, 16, 0.4], ["collect", "rotten_flesh", 16, 32, 0.12], ["collect", "bone", 8, 16, 0.25], ["collect", "spider_eye", 4, 8, 0.5]],
	8: [["collect", "iron_ingot", 8, 16, 0.4], ["collect", "coal", 16, 32, 0.12], ["kill", "zombie", 10, 20, 0.35]],
	9: [["kill", "creeper", 4, 8, 0.8], ["kill", "spider", 6, 12, 0.5], ["kill", "zombie", 10, 20, 0.35], ["collect", "iron_ingot", 6, 12, 0.45]],
	10: [["mine", "iron_ore", 8, 16, 0.4], ["mine", "coal_ore", 16, 32, 0.15], ["mine", "stone", 64, 128, 0.04], ["collect", "iron_ingot", 8, 12, 0.45]],
	11: [["collect", "beef", 8, 16, 0.3], ["collect", "porkchop", 8, 16, 0.3], ["collect", "chicken", 6, 12, 0.35], ["collect", "mutton", 6, 12, 0.35]],
	12: [["collect", "leather", 8, 16, 0.35], ["collect", "rabbit_hide", 4, 8, 0.6]],
	13: [["mine", "stone", 64, 160, 0.035], ["collect", "clay_ball", 16, 32, 0.15], ["collect", "cobblestone", 64, 128, 0.04], ["mine", "deepslate", 64, 128, 0.04]],
};
const generic = [["kill", "zombie", 8, 16, 0.4], ["kill", "skeleton", 8, 16, 0.4], ["travel", "", 500, 1000, 0.006], ["mine", "logs", 32, 64, 0.08]];

const pretty = (id) =>
	id
		.split("_")
		.map((w) => w.charAt(0).toUpperCase() + w.slice(1))
		.join(" ");

function random(seed) {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function hash(text) {
	let h = 2166136261;
	for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
	return h >>> 0;
}

const today = () => Math.floor(world.getAbsoluteTime() / 24000);
const matchesItem = (target, typeId) => (target === "wool" ? /^minecraft:[a-z_]*wool$/.test(typeId) : typeId === `minecraft:${target}`);

function describe(quest) {
	const amount = quest.amount.toLocaleString("en-US");
	switch (quest.type) {
		case "collect":
			return `Bring ${amount} ${quest.target === "wool" ? "Wool (any color)" : pretty(quest.target)}`;
		case "kill":
			return `Kill ${amount} ${groups[quest.target]?.name ?? pretty(quest.target)}`;
		case "mine":
			return `Mine ${amount} ${groups[quest.target]?.name ?? pretty(quest.target)}`;
		case "travel":
			return `Travel ${amount} blocks`;
	}
	return "Quest";
}

const rewardText = (quest) => `§a${quest.emeralds} Emerald${quest.emeralds === 1 ? "" : "s"}§7, §a${quest.xp} XP`;

class VillagerQuestsModule extends Module {
	constructor() {
		super(
			"Villager Quests",
			"The Quest Master in every village gives small quests: collect items, kill mobs, mine blocks or travel.",
			"Every village gets a Quest Master (purple robe, gold ! above the head) with 5 new quests each day. Use it to take quests and hand in finished ones for emeralds and XP. Your quests also show in Achievements > Quests.",
			false,
			"textures/items/emerald",
		);
		this.settings = {
			maxActive: { type: "slider", label: "Max Active Quests", tooltip: "How many quests a player can have at the same time.", min: 1, max: 6, step: 1 },
			rewardScale: { type: "slider", label: "Reward Amount (%%%)", tooltip: "Scales the emeralds and XP of every quest.", min: 25, max: 300, step: 25 },
		};
		this.isEnabled = true;
		this.maxActive = 3;
		this.rewardScale = 100;
		this.cache = new Map();

		world.afterEvents.playerLeave.subscribe(({ playerId }) => this.cache.delete(playerId));
	}

	onPlayerInteractWithEntity(event) {
		const { player, target } = event;
		if (target?.typeId === masterId) {
			event.cancel = true;
			let sleeping = false;
			try {
				sleeping = target.isSleeping === true;
			} catch (e) {}
			if (sleeping) return;
			system.run(() => {
				if (!player.isValid || !target.isValid) return;
				CTsAPI.utils.playSound(player, "mob.villager.haggle", { volume: 1.0 }, target.location);
				this.openBoard(player, target);
			});
			return;
		}
	}

	data(player) {
		let data = this.cache.get(player.id);
		if (data) return data;
		data = { active: [], taken: {}, day: today() };
		try {
			const raw = player.getDynamicProperty(questsKey);
			if (typeof raw === "string") Object.assign(data, JSON.parse(raw));
		} catch (e) {}
		this.cache.set(player.id, data);
		return data;
	}

	save(player) {
		const data = this.data(player);
		try {
			player.setDynamicProperty(questsKey, JSON.stringify(data));
		} catch (e) {}
	}

	jobOf(villager) {
		if (villager.typeId === masterId) return "Quest Master";
		return professions[villager.getComponent("minecraft:variant")?.value ?? 0];
	}

	offers(villager) {
		const job = this.jobOf(villager);
		if (!job) return [];
		const master = villager.typeId === masterId;
		const profession = master ? 0 : villager.getComponent("minecraft:variant")?.value ?? 0;
		const day = today();
		const next = random(hash(villager.id) ^ Math.imul(day + 1, 2654435761));
		const pool = master ? [...Object.values(pools).flat(), ...generic] : [...(pools[profession] ?? []), ...generic];
		const count = master ? offersPerMaster : offersPerVillager;
		const picks = [];
		const used = new Set();
		while (picks.length < count && used.size < pool.length) {
			const index = Math.floor(next() * pool.length);
			if (used.has(index)) continue;
			used.add(index);
			const [type, target, min, max, rate] = pool[index];
			const amount = Math.round(min + next() * (max - min));
			const emeralds = Math.max(1, Math.round(amount * rate * (this.rewardScale / 100)));
			picks.push({ key: `${villager.id}:${day}:${picks.length}`, type, target, amount, emeralds, xp: Math.max(5, Math.round(emeralds * 6 * (this.rewardScale / 100))), giver: job });
		}
		return picks;
	}

	progress(player, quest) {
		const s = stats();
		switch (quest.type) {
			case "collect":
				return this.carried(player, quest.target);
			case "kill":
			case "mine": {
				const group = groups[quest.target];
				const map = quest.type === "kill" ? "mobs" : "blocks";
				const test = group?.test ?? ((id) => (group?.ids ?? [quest.target]).includes(id));
				return Math.max(0, (s?.sumWhere(player.id, map, 0, test) ?? 0) - quest.base);
			}
			case "travel":
				return Math.max(0, Math.floor((s?.load(player.id)?.distance ?? 0) - quest.base));
		}
		return 0;
	}

	baseline(player, quest) {
		const s = stats();
		if (quest.type === "kill" || quest.type === "mine") {
			const group = groups[quest.target];
			const map = quest.type === "kill" ? "mobs" : "blocks";
			const test = group?.test ?? ((id) => (group?.ids ?? [quest.target]).includes(id));
			return s?.sumWhere(player.id, map, 0, test) ?? 0;
		}
		if (quest.type === "travel") return Math.floor(s?.load(player.id)?.distance ?? 0);
		return 0;
	}

	carried(player, target) {
		const container = player.getComponent("inventory")?.container;
		if (!container) return 0;
		let count = 0;
		for (let i = 0; i < container.size; i++) {
			const item = container.getItem(i);
			if (item && matchesItem(target, item.typeId)) count += item.amount;
		}
		return count;
	}

	takeItems(player, target, amount) {
		const container = player.getComponent("inventory")?.container;
		if (!container) return false;
		let left = amount;
		for (let i = 0; i < container.size && left > 0; i++) {
			const item = container.getItem(i);
			if (!item || !matchesItem(target, item.typeId)) continue;
			if (item.amount <= left) {
				left -= item.amount;
				container.setItem(i, undefined);
			} else {
				item.amount -= left;
				container.setItem(i, item);
				left = 0;
			}
		}
		return left === 0;
	}

	ready(player, quest) {
		return this.progress(player, quest) >= quest.amount;
	}

	tick() {
		if (system.currentTick % 100 !== 25) return;
		for (const player of world.getAllPlayers()) {
			try {
				const data = this.data(player);
				let changed = false;
				for (const quest of data.active) {
					if (quest.type === "collect" || quest.notified || !this.ready(player, quest)) continue;
					quest.notified = true;
					changed = true;
					showToast(player, { icon: "textures/items/emerald", title: "§aQuest Complete!", text: "§fHand it in at the Quest Master" });
					CTsAPI.utils.playSound(player, "random.levelup", { volume: 0.5, pitch: 1.5 });
				}
				if (changed) this.save(player);
			} catch (e) {}
		}
	}

	accept(player, offer) {
		const data = this.data(player);
		if (data.active.length >= this.maxActive) {
			player.playSound("mob.villager.no");
			return CTsAPI.msg.sendErrorMessage(player, `§7You already have §c${data.active.length} §7quests. Finish or abandon one first.`);
		}
		if (data.taken[offer.key]) return;
		const quest = { ...offer };
		quest.base = this.baseline(player, quest);
		data.active.push(quest);
		data.taken[offer.key] = 1;
		this.save(player);
		player.playSound("mob.villager.yes");
		CTsAPI.msg.sendSuccessMessage(player, `§7Quest accepted: §f${describe(quest)}§7.`, false);
	}

	claim(player, quest) {
		const data = this.data(player);
		if (!this.ready(player, quest)) return;
		if (quest.type === "collect" && !this.takeItems(player, quest.target, quest.amount)) return;
		data.active = data.active.filter((q) => q !== quest);
		this.save(player);
		CTsAPI.utils.addItem(player, new ItemStack("minecraft:emerald", quest.emeralds));
		CTsAPI.utils.addExperience(player, quest.xp);
		stats()?.add(player, "questsDone", 1);
		CTsAPI.utils.playSound(player, "random.levelup", { volume: 0.6, pitch: 1.3 });
		CTsAPI.msg.sendSuccessMessage(player, `§7Quest done: §f${describe(quest)}§7. Reward: ${rewardText(quest)}`, false);
	}

	async abandon(player, quest) {
		const form = new MessageFormData().title("Abandon Quest").body(`Abandon "${describe(quest)}"?\nYou can't take this offer again today.`).button1("Keep").button2("Abandon");
		const r = await form.show(player);
		if (r.canceled || r.selection !== 1) return;
		const data = this.data(player);
		data.active = data.active.filter((q) => q !== quest);
		this.save(player);
		CTsAPI.msg.sendInfoMessage(player, `§7Quest abandoned: §f${describe(quest)}§7.`);
	}

	activeRows(player, clickable = false) {
		const data = this.data(player);
		const rows = [{ header: `My Quests  ${data.active.length}/${this.maxActive}` }];
		if (!data.active.length) rows.push({ line: "§7No quests. Find the Quest Master in a village to get some." });
		data.active.forEach((quest, k) => {
			const progress = Math.min(quest.amount, this.progress(player, quest));
			const done = progress >= quest.amount;
			const cols = [`${done ? "§a" : "§f"}${describe(quest)}`, "", "", done ? (clickable ? "§aClaim" : "§aDone") : `§f${progress}§7/${quest.amount}`];
			if (clickable) rows.push({ button: cols, id: `quest:${k}` });
			else rows.push({ cols });
			rows.push({ line: `§7From ${quest.giver === "Quest Master" ? "the" : "a"} ${quest.giver}. Reward: ${rewardText(quest)}${clickable && !done ? " §8(press to abandon)" : ""}` });
		});
		return rows;
	}

	async openBoard(player, villager, tab = 0) {
		const data = this.data(player);
		const day = today();
		if (data.day !== day) {
			data.day = day;
			data.taken = {};
			this.save(player);
		}
		const job = this.jobOf(villager);
		const offers = this.offers(villager);
		const rows = [];
		if (tab === 0) {
			if (!job) rows.push({ line: "§7This villager has no job, so it has no quests for you. Villagers with a job have new quests every day." });
			else {
				rows.push({ header: `${job} Offers` });
				if (data.active.length >= this.maxActive) rows.push({ line: `§cYou already have ${data.active.length} quests. Finish or abandon one first.` });
				offers.forEach((offer, k) => {
					const taken = !!data.taken[offer.key];
					const cols = [`${taken ? "§7" : "§f"}${describe(offer)}`, "", "", taken ? "§7Taken" : "§aAccept"];
					if (taken) rows.push({ cols });
					else rows.push({ button: cols, id: `offer:${k}` });
					rows.push({ line: `§7Reward: ${rewardText(offer)}` });
				});
				rows.push({ line: "§8New quests every day." });
			}
		} else rows.push(...this.activeRows(player, true));
		const result = await showTabbed(player, {
			title: job ? `${job} Quests` : "Villager",
			tabs: ["Offers", "My Quests"],
			tab,
			left: tab === 0 ? "Offers" : "My Quests",
			right: `${data.active.length}/${this.maxActive}`,
			rows,
		});
		if (!result || result.type === "closed" || !villager.isValid) return;
		if (result.type === "tab") return this.openBoard(player, villager, result.index);
		if (result.type !== "row" || !result.id) return this.openBoard(player, villager, tab);
		const [kind, index] = result.id.split(":");
		if (kind === "offer") {
			const offer = offers[Number(index)];
			if (offer) this.accept(player, offer);
			return this.openBoard(player, villager, 0);
		}
		const quest = data.active[Number(index)];
		if (quest) {
			if (this.ready(player, quest)) this.claim(player, quest);
			else await this.abandon(player, quest);
		}
		return this.openBoard(player, villager, 1);
	}

	spawnMaster(dimension, location) {
		const master = dimension.spawnEntity(masterId, location);
		master.nameTag = masterName;
		return master;
	}
}

const questsModule = new VillagerQuestsModule();
moduleManager.registerModule(questsModule);

world.beforeEvents.playerInteractWithEntity.subscribe((event) => {
	if (!questsModule.isEnabled) return;
	try {
		questsModule.onPlayerInteractWithEntity(event);
	} catch (e) {}
});

const readied = new Set();
function seen(entity) {
	if (entity?.typeId !== masterId) return;
	if (readied.has(entity.id)) return;
	readied.add(entity.id);
	system.run(() => {
		try {
			if (entity.isValid && !entity.getComponent("minecraft:variant")) entity.triggerEvent("es:initialize_quest_master");
		} catch (e) {}
	});
}
world.afterEvents.entityLoad.subscribe(({ entity }) => seen(entity));

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
	customCommandRegistry.registerCommand(
		{
			name: "es:questmaster",
			description: "Places a Quest Master where you stand.",
			permissionLevel: CommandPermissionLevel.GameDirectors,
			cheatsRequired: false,
		},
		(origin) => {
			const player = origin.sourceEntity;
			if (player?.typeId !== "minecraft:player") return;
			system.run(() => {
				if (!questsModule.isEnabled) return CTsAPI.msg.sendErrorMessage(player, "§cThe Villager Quests module is currently disabled.");
				questsModule.spawnMaster(player.dimension, player.location);
				CTsAPI.msg.sendSuccessMessage(player, "§7A §eQuest Master §7is here now.");
			});
		},
	);
});

const formerTag = "es:former_quest_master";
const recentRemovals = [];

function rememberRemoval(entity, kind) {
	const now = system.currentTick;
	while (recentRemovals.length && now - recentRemovals[0].tick > 40) recentRemovals.shift();
	recentRemovals.push({ kind, tick: now, dimension: entity.dimension.id, location: { ...entity.location }, name: entity.nameTag });
}

function takeRemoval(entity, kind) {
	const now = system.currentTick;
	const index = recentRemovals.findIndex(
		(r) => r.kind === kind && now - r.tick <= 40 && r.dimension === entity.dimension.id && Math.hypot(r.location.x - entity.location.x, r.location.y - entity.location.y, r.location.z - entity.location.z) < 3,
	);
	return index < 0 ? undefined : recentRemovals.splice(index, 1)[0];
}

world.beforeEvents.entityRemove.subscribe(({ removedEntity }) => {
	try {
		if (removedEntity.typeId === masterId) rememberRemoval(removedEntity, "master");
		else if (removedEntity.typeId === "minecraft:zombie_villager_v2" && removedEntity.hasTag(formerTag)) rememberRemoval(removedEntity, "zombie");
	} catch (e) {}
});

world.afterEvents.entitySpawn.subscribe(({ entity, cause }) => {
	if (cause !== "Transformed") return;
	try {
		if (entity.typeId === "minecraft:zombie_villager_v2") {
			if (takeRemoval(entity, "master")) entity.addTag(formerTag);
		} else if (entity.typeId === "minecraft:villager_v2") {
			const former = takeRemoval(entity, "zombie");
			if (!former) return;
			const { dimension, location } = entity;
			entity.remove();
			questsModule.spawnMaster(dimension, location);
		}
	} catch (e) {}
});
