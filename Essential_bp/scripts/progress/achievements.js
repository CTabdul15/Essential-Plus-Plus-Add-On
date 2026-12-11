import { CommandPermissionLevel, ItemStack, system, world } from "@minecraft/server";
import { Module, moduleManager } from "../mainCore.js";
import { showTabbed } from "../ui/essential_ui.js";
import { showToast } from "../ui/hud_channel.js";

const doneKey = "es:achievements";
const categories = ["Mining", "Combat", "World", "Quests"];

const stats = () => moduleManager.modules.get("Stats");

const isChallenge = (achievement) => achievement.challenge ?? (achievement.reward?.xp ?? 0) >= 150;
const any = (...ids) => (id) => ids.includes(id);
const ends = (...suffixes) => (id) => suffixes.some((s) => id.endsWith(s));

const logs = ends("_log", "_stem", "_wood", "_hyphae");
const hostile = any(
	"zombie",
	"husk",
	"drowned",
	"zombie_villager",
	"zombie_villager_v2",
	"skeleton",
	"stray",
	"bogged",
	"wither_skeleton",
	"creeper",
	"spider",
	"cave_spider",
	"enderman",
	"witch",
	"slime",
	"magma_cube",
	"phantom",
	"pillager",
	"vindicator",
	"evoker",
	"ravager",
	"blaze",
	"ghast",
	"hoglin",
	"piglin_brute",
	"zoglin",
	"guardian",
	"elder_guardian",
	"shulker",
	"silverfish",
	"endermite",
	"vex",
	"breeze",
	"creaking",
	"warden",
);

const mined = (id, test) => stats()?.sumWhere(id, "blocks", 0, test) ?? 0;
const kills = (id, test) => stats()?.sumWhere(id, "mobs", 0, test) ?? 0;
const general = (id, key) => stats()?.load(id)?.[key] ?? 0;

const list = [
	{ id: "wood", cat: 0, name: "Getting Wood", desc: "Chop down a tree.", icon: "textures/blocks/log_oak", goal: 1, progress: (p) => mined(p, logs), reward: { xp: 10 } },
	{ id: "stone_age", cat: 0, name: "Stone Age", desc: "Mine 64 stone blocks.", icon: "textures/blocks/cobblestone", goal: 64, progress: (p) => mined(p, any("stone", "cobblestone", "deepslate", "cobbled_deepslate", "andesite", "diorite", "granite", "tuff")), reward: { xp: 20 } },
	{ id: "coal", cat: 0, name: "Hot Topic", desc: "Mine 32 coal ore.", icon: "textures/items/coal", goal: 32, progress: (p) => mined(p, any("coal_ore", "deepslate_coal_ore")), reward: { xp: 25, items: [["minecraft:torch", 16]] } },
	{ id: "iron", cat: 0, name: "Iron Age", desc: "Mine 16 iron ore.", icon: "textures/items/iron_ingot", goal: 16, progress: (p) => mined(p, any("iron_ore", "deepslate_iron_ore")), reward: { xp: 40, items: [["minecraft:bread", 8]] } },
	{ id: "diamonds", cat: 0, name: "Diamonds!", desc: "Mine a diamond ore.", icon: "textures/items/diamond", goal: 1, progress: (p) => mined(p, any("diamond_ore", "deepslate_diamond_ore")), reward: { xp: 60 } },
	{ id: "diamond_hoarder", cat: 0, name: "Diamond Hoarder", desc: "Mine 25 diamond ores.", icon: "textures/items/diamond", goal: 25, progress: (p) => mined(p, any("diamond_ore", "deepslate_diamond_ore")), reward: { xp: 200, items: [["minecraft:emerald", 8]] } },
	{ id: "debris", cat: 0, name: "Hidden in the Depths", desc: "Mine ancient debris.", icon: "textures/blocks/ancient_debris_side", goal: 1, progress: (p) => mined(p, any("ancient_debris")), reward: { xp: 150 } },
	{ id: "lumberjack", cat: 0, name: "Lumberjack", desc: "Chop 500 logs.", icon: "textures/items/iron_axe", goal: 500, progress: (p) => mined(p, logs), reward: { xp: 100, items: [["minecraft:emerald", 4]] } },
	{ id: "excavator", cat: 0, name: "Excavator", desc: "Mine 1,000 blocks.", icon: "textures/items/iron_pickaxe", goal: 1000, progress: (p) => general(p, "mined"), reward: { xp: 100 } },
	{ id: "mountain_mover", cat: 0, name: "Mountain Mover", desc: "Mine 10,000 blocks.", icon: "textures/items/diamond_pickaxe", goal: 10000, progress: (p) => general(p, "mined"), reward: { xp: 500, items: [["minecraft:emerald", 16]] } },
	{ id: "builder", cat: 0, name: "Builder", desc: "Place 1,000 blocks.", icon: "textures/blocks/brick", goal: 1000, progress: (p) => general(p, "placed"), reward: { xp: 100 } },
	{ id: "architect", cat: 0, name: "Architect", desc: "Place 10,000 blocks.", icon: "textures/blocks/stonebrick", goal: 10000, progress: (p) => general(p, "placed"), reward: { xp: 500, items: [["minecraft:emerald", 16]] } },
	{ id: "first_kill", cat: 1, name: "Monster Hunter", desc: "Kill a hostile mob.", icon: "textures/items/wood_sword", goal: 1, progress: (p) => kills(p, hostile), reward: { xp: 10 } },
	{ id: "zombies", cat: 1, name: "Zombie Slayer", desc: "Kill 100 zombies (any kind).", icon: "textures/items/rotten_flesh", goal: 100, progress: (p) => kills(p, any("zombie", "husk", "drowned", "zombie_villager", "zombie_villager_v2")), reward: { xp: 100, items: [["minecraft:emerald", 4]] } },
	{ id: "skeletons", cat: 1, name: "Bone Collector", desc: "Kill 50 skeletons (any kind).", icon: "textures/items/bone", goal: 50, progress: (p) => kills(p, any("skeleton", "stray", "bogged", "wither_skeleton")), reward: { xp: 100, items: [["minecraft:arrow", 32]] } },
	{ id: "creepers", cat: 1, name: "Creeper Defuser", desc: "Kill 25 creepers.", icon: "textures/items/gunpowder", goal: 25, progress: (p) => kills(p, any("creeper")), reward: { xp: 100 } },
	{ id: "spiders", cat: 1, name: "Arachnophobia", desc: "Kill 25 spiders.", icon: "textures/items/spider_eye", goal: 25, progress: (p) => kills(p, any("spider", "cave_spider")), reward: { xp: 100 } },
	{ id: "endermen", cat: 1, name: "Staring Contest", desc: "Kill 10 endermen.", icon: "textures/items/ender_pearl", goal: 10, progress: (p) => kills(p, any("enderman")), reward: { xp: 150 } },
	{ id: "slayer", cat: 1, name: "Monster Slayer", desc: "Kill 1,000 mobs.", icon: "textures/items/diamond_sword", goal: 1000, progress: (p) => general(p, "mobKills"), reward: { xp: 500, items: [["minecraft:emerald", 16]] } },
	{ id: "elder", cat: 1, name: "Guardian of the Deep", desc: "Kill an elder guardian.", icon: "textures/items/prismarine_shard", goal: 1, progress: (p) => kills(p, any("elder_guardian")), reward: { xp: 300 } },
	{ id: "warden", cat: 1, name: "Silence!", desc: "Kill a warden.", icon: "textures/items/echo_shard", goal: 1, progress: (p) => kills(p, any("warden")), reward: { xp: 500 } },
	{ id: "wither", cat: 1, name: "Withering Heights", desc: "Kill the Wither.", icon: "textures/items/nether_star", goal: 1, progress: (p) => kills(p, any("wither")), reward: { xp: 1000 } },
	{ id: "dragon", cat: 1, name: "Free the End", desc: "Kill the Ender Dragon.", icon: "textures/items/dragons_breath", goal: 1, progress: (p) => kills(p, any("ender_dragon")), reward: { xp: 1000 } },
	{ id: "survivor", cat: 1, name: "Survivor", desc: "Play 2 hours without dying.", icon: "textures/items/apple_golden", goal: 7200, format: "time", progress: (p) => general(p, "playtime") - general(p, "lastDeathAt"), reward: { xp: 200, items: [["minecraft:golden_apple", 1]] } },
	{ id: "marathon", cat: 2, name: "Marathon", desc: "Travel 10 km.", icon: "textures/items/leather_boots", goal: 10000, format: "distance", progress: (p) => general(p, "distance"), reward: { xp: 100 } },
	{ id: "globetrotter", cat: 2, name: "Globetrotter", desc: "Travel 100 km.", icon: "textures/items/map_filled", goal: 100000, format: "distance", progress: (p) => general(p, "distance"), reward: { xp: 500, items: [["minecraft:emerald", 16]] } },
	{ id: "swimmer", cat: 2, name: "Swimmer", desc: "Swim 1 km.", icon: "textures/items/fish_raw", goal: 1000, format: "distance", progress: (p) => general(p, "swum"), reward: { xp: 100 } },
	{ id: "sky_high", cat: 2, name: "Sky High", desc: "Fly 1 km with an elytra.", icon: "textures/items/elytra", goal: 1000, format: "distance", progress: (p) => general(p, "flown"), reward: { xp: 200, items: [["minecraft:firework_rocket", 16]] } },
	{ id: "bunny", cat: 2, name: "Bunny Hop", desc: "Jump 1,000 times.", icon: "textures/items/rabbit_foot", goal: 1000, progress: (p) => general(p, "jumps"), reward: { xp: 50 } },
	{ id: "nether", cat: 2, name: "We Need to Go Deeper", desc: "Enter the Nether.", icon: "textures/blocks/netherrack", goal: 1, progress: (p) => general(p, "visitedNether"), reward: { xp: 50 } },
	{ id: "end", cat: 2, name: "The End?", desc: "Enter the End.", icon: "textures/blocks/end_stone", goal: 1, progress: (p) => general(p, "visitedEnd"), reward: { xp: 200 } },
	{ id: "deep", cat: 2, name: "Deep Dive", desc: "Go below Y -55.", icon: "textures/blocks/deepslate/deepslate", goal: 1, progress: (p) => (general(p, "lowestY") <= -55 ? 1 : 0), reward: { xp: 50 } },
	{ id: "farmer", cat: 2, name: "Green Thumb", desc: "Harvest 100 crops.", icon: "textures/items/wheat", goal: 100, progress: (p) => mined(p, any("wheat", "carrots", "potatoes", "beetroot", "nether_wart", "melon_block", "pumpkin", "sweet_berry_bush", "cocoa")), reward: { xp: 50, items: [["minecraft:bone_meal", 16]] } },
	{ id: "snack", cat: 2, name: "Snack Time", desc: "Eat or drink 100 times.", icon: "textures/items/cookie", goal: 100, progress: (p) => general(p, "consumed"), reward: { xp: 50, items: [["minecraft:cooked_beef", 8]] } },
	{ id: "dedicated", cat: 2, name: "Dedicated", desc: "Play for 10 hours.", icon: "textures/items/clock_item", goal: 36000, format: "time", progress: (p) => general(p, "playtime"), reward: { xp: 300 } },
	{ id: "quest_1", cat: 3, name: "Helping Hand", desc: "Finish a villager quest.", icon: "textures/items/emerald", goal: 1, progress: (p) => general(p, "questsDone"), reward: { xp: 25 } },
	{ id: "quest_10", cat: 3, name: "Village Hero", desc: "Finish 10 villager quests.", icon: "textures/items/emerald", goal: 10, progress: (p) => general(p, "questsDone"), reward: { xp: 150, items: [["minecraft:emerald", 8]] } },
	{ id: "quest_50", cat: 3, name: "Legend of the Village", desc: "Finish 50 villager quests.", icon: "textures/items/totem", goal: 50, progress: (p) => general(p, "questsDone"), reward: { xp: 500, items: [["minecraft:totem_of_undying", 1]] } },
];

function show(value, format) {
	if (format === "time") {
		const h = Math.floor(value / 3600);
		const m = Math.floor((value % 3600) / 60);
		return h ? `${h}h ${m}m` : `${m}m`;
	}
	if (format === "distance") return value >= 1000 ? `${(value / 1000).toFixed(1)} km` : `${Math.floor(value)} m`;
	return Math.floor(value).toLocaleString("en-US");
}

const itemName = (id) =>
	id
		.slice(id.indexOf(":") + 1)
		.split("_")
		.map((w) => w.charAt(0).toUpperCase() + w.slice(1))
		.join(" ");

function rewardText(reward) {
	const parts = [];
	if (reward.xp) parts.push(`§a${reward.xp} XP`);
	for (const [id, amount] of reward.items ?? []) parts.push(`§d${amount}x ${itemName(id)}`);
	return parts.join("§7, ");
}

class AchievementsModule extends Module {
	constructor() {
		super(
			"Achievements",
			"Goals for mining, fighting, exploring and quests, with XP and item rewards.",
			"Open the list from the menu. Progress comes from your statistics (also tracked while the Stats module is off). A toast shows up when you unlock one.",
			false,
			"textures/items/diamond",
		);
		this.settings = {
			rewards: { type: "toggle", label: "Give Rewards", tooltip: "Gives the XP and items of an achievement when it's unlocked." },
			announce: { type: "toggle", label: "Announce in Chat", tooltip: "Tells everyone in chat when a player unlocks an achievement." },
			toast: { type: "toggle", label: "Show Toast", tooltip: "Shows a small popup at the top right when you unlock an achievement." },
		};
		this.isEnabled = true;
		this.rewards = true;
		this.announce = true;
		this.toast = true;
		this.cache = new Map();
		this.checked = new Map();

		world.afterEvents.playerLeave.subscribe(({ playerId }) => {
			this.cache.delete(playerId);
			this.checked.delete(playerId);
		});
	}

	done(player) {
		let done = this.cache.get(player.id);
		if (done) return done;
		done = {};
		try {
			const raw = player.getDynamicProperty(doneKey);
			if (typeof raw === "string") done = JSON.parse(raw);
		} catch (e) {}
		this.cache.set(player.id, done);
		return done;
	}

	summary(player) {
		const done = this.done(player);
		return { done: list.filter((a) => done[a.id]).length, total: list.length };
	}

	tick() {
		if (system.currentTick % 5 !== 0) return;
		const tracker = stats();
		if (!tracker) return;
		for (const player of world.getAllPlayers()) {
			try {
				const version = tracker.version(player.id);
				if (this.checked.get(player.id) === version) continue;
				this.checked.set(player.id, version);
				this.check(player);
			} catch (e) {
				console.warn(`[Achievements] ${e}`);
			}
		}
	}

	check(player) {
		const done = this.done(player);
		const unlocked = [];
		for (const achievement of list) {
			if (done[achievement.id]) continue;
			if (achievement.progress(player.id) < achievement.goal) continue;
			done[achievement.id] = Date.now();
			unlocked.push(achievement);
		}
		if (!unlocked.length) return;
		player.setDynamicProperty(doneKey, JSON.stringify(done));
		const quiet = unlocked.length > 3;
		for (const achievement of unlocked) this.unlock(player, achievement, quiet);
		if (quiet) {
			if (this.toast) showToast(player, { icon: "textures/items/diamond", title: "§eAchievements Get!", text: `§f${unlocked.length} unlocked` });
			CTsAPI.utils.playSound(player, "random.levelup", { volume: 0.6, pitch: 1.2 });
			const message = `§7${player.name} has made §a${unlocked.length} achievements§7 at once!`;
			if (this.announce) world.sendMessage(message);
			else player.sendMessage(message);
		}
	}

	unlock(player, achievement, quiet = false) {
		if (this.rewards) {
			if (achievement.reward.xp) CTsAPI.utils.addExperience(player, achievement.reward.xp);
			for (const [id, amount] of achievement.reward.items ?? []) {
				try {
					CTsAPI.utils.addItem(player, new ItemStack(id, amount));
				} catch (e) {}
			}
		}
		if (quiet) {
			player.sendMessage(`§8» §a${achievement.name}${this.rewards ? ` §7- ${rewardText(achievement.reward)}` : ""}`);
			return;
		}
		const challenge = isChallenge(achievement);
		if (this.toast) {
			showToast(player, {
				icon: achievement.icon,
				title: challenge ? "§dChallenge Complete!" : "§eAchievement Get!",
				text: `§f${achievement.name}`,
				background: challenge ? "textures/cui/tile_purple" : "textures/cui/tile_gold",
			});
		}
		if (challenge) {
			CTsAPI.utils.playSound(player, "random.toast", { volume: 1, pitch: 1 });
			CTsAPI.utils.playSound(player, "random.levelup", { volume: 0.8, pitch: 0.8 });
			CTsAPI.utils.playSound(player, "firework.twinkle", { volume: 0.6, pitch: 1 });
		} else CTsAPI.utils.playSound(player, "random.levelup", { volume: 0.6, pitch: 1.2 });
		const message = challenge ? `§7${player.name} has completed the challenge §d[${achievement.name}]` : `§7${player.name} has made the achievement §a[${achievement.name}]`;
		if (this.announce) world.sendMessage(message);
		else player.sendMessage(message);
		if (this.rewards) player.sendMessage(`§8» §7Reward: ${rewardText(achievement.reward)}`);
	}

	rows(player, cat) {
		const done = this.done(player);
		const rows = [];
		const inCat = list.filter((a) => a.cat === cat);
		const count = inCat.filter((a) => done[a.id]).length;
		rows.push({ header: `${categories[cat]}  ${count}/${inCat.length}` });
		for (const a of inCat) {
			const finished = !!done[a.id];
			const value = Math.min(a.goal, Math.max(0, a.progress(player.id)));
			const progress = finished ? "§aDone" : a.goal === 1 ? "§7Not yet" : `§f${show(value, a.format)}§7/${show(a.goal, a.format)}`;
			rows.push({ cols: [`${finished ? "§a" : "§e"}${a.name}`, "", "", progress] });
			rows.push({ line: this.rewards ? `§b${a.desc} §7Reward: ${rewardText(a.reward)}` : `§b${a.desc}` });
		}
		return rows;
	}

	async openScreen(player, back, tab = 0) {
		stats()?.saveAll?.();
		const rows = this.rows(player, tab);
		if (tab === 3) {
			const quests = moduleManager.modules.get("Villager Quests");
			if (quests?.isEnabled && typeof quests.activeRows === "function") rows.unshift(...quests.activeRows(player));
		}
		const done = this.done(player);
		const inTab = list.filter((a) => a.cat === tab);
		const result = await showTabbed(player, {
			title: "Achievements",
			tabs: categories,
			tab,
			left: categories[tab],
			right: `${inTab.filter((a) => done[a.id]).length}/${inTab.length}`,
			rows,
		});
		if (!result) return;
		if (result.type === "closed") return back?.();
		if (result.type === "tab") return this.openScreen(player, back, result.index);
		return this.openScreen(player, back, tab);
	}
}

const achievementsModule = new AchievementsModule();
moduleManager.registerModule(achievementsModule);

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
	customCommandRegistry.registerCommand(
		{
			name: "es:achievements",
			description: "Shows your achievements and quests.",
			permissionLevel: CommandPermissionLevel.Any,
			cheatsRequired: false,
		},
		(origin) => {
			const player = origin.sourceEntity;
			if (player?.typeId !== "minecraft:player") return;
			system.run(() => {
				if (!achievementsModule.isEnabled) return CTsAPI.msg.sendErrorMessage(player, "§cThe Achievements module is currently disabled.");
				achievementsModule.openScreen(player);
			});
		},
	);
});
