import { CommandPermissionLevel, DisplaySlotId, EquipmentSlot, system, world } from "@minecraft/server";
import { Module, moduleManager } from "../mainCore.js";
import { showTabbed } from "../ui/essential_ui.js";

const keyPrefix = "es:stats:";
const mapPrefix = "es:statx:";
const partSize = 30000;
const rowsPerPage = 40;
const maxHit = 1024;
const brokenDamage = 1e12;

const stats = [
	{ key: "playtime", name: "Playtime", format: (v) => duration(v) },
	{ key: "mobKills", name: "Mobs Killed" },
	{ key: "playerKills", name: "Players Killed" },
	{ key: "deaths", name: "Deaths" },
	{ key: "mined", name: "Blocks Mined" },
	{ key: "placed", name: "Blocks Placed" },
	{ key: "distance", name: "Distance Traveled", format: (v) => distance(v) },
	{ key: "joins", name: "Times Joined" },
];
const sidebarId = "es_stats";
const sidebarStats = [
	{ key: "playtime", name: "Playtime (min)", value: (v) => Math.floor(v / 60) },
	{ key: "mobKills", name: "Mobs Killed" },
	{ key: "playerKills", name: "Players Killed" },
	{ key: "deaths", name: "Deaths" },
	{ key: "mined", name: "Blocks Mined" },
	{ key: "placed", name: "Blocks Placed" },
	{ key: "distance", name: "Distance (blocks)" },
	{ key: "joins", name: "Times Joined" },
];

const general = [
	{
		header: "Time",
		rows: [
			{ name: "Time Played", value: (d) => duration(d.playtime) },
			{ name: "Time Since Last Death", value: (d) => duration(Math.max(0, d.playtime - (d.lastDeathAt ?? 0))) },
			{ name: "Time Sneaking", value: (d) => duration(d.sneakTime) },
			{ name: "Times Joined", key: "joins" },
		],
	},
	{
		header: "Combat",
		rows: [
			{ name: "Mobs Killed", key: "mobKills" },
			{ name: "Players Killed", key: "playerKills" },
			{ name: "Deaths", key: "deaths" },
			{ name: "Damage Dealt", value: (d) => hearts(d.damageDealt) },
			{ name: "Damage Taken", value: (d) => hearts(d.damageTaken) },
		],
	},
	{
		header: "Movement",
		rows: [
			{ name: "Distance Traveled", value: (d) => distance(d.distance) },
			{ name: "Distance Walked", value: (d) => distance(d.walked) },
			{ name: "Distance Sprinted", value: (d) => distance(d.sprinted) },
			{ name: "Distance Crouched", value: (d) => distance(d.crouched) },
			{ name: "Distance Swum", value: (d) => distance(d.swum) },
			{ name: "Distance Flown", value: (d) => distance(d.flown) },
			{ name: "Distance Climbed", value: (d) => distance(d.climbed) },
			{ name: "Distance Fallen", value: (d) => distance(d.fallen) },
			{ name: "Distance by Ride", value: (d) => distance(d.rode) },
			{ name: "Jumps", key: "jumps" },
		],
	},
	{
		header: "Items",
		rows: [
			{ name: "Blocks Mined", key: "mined" },
			{ name: "Blocks Placed", key: "placed" },
			{ name: "Items Used", key: "itemsUsed" },
			{ name: "Items Picked Up", key: "itemsPickedUp" },
			{ name: "Items Dropped", key: "itemsDropped" },
			{ name: "Items Broken", key: "itemsBroken" },
			{ name: "Food and Potions Consumed", key: "consumed" },
		],
	},
];

const maps = {
	blocks: { short: "b", columns: ["Mined", "Placed"], tab: "Blocks", label: "Block" },
	items: { short: "i", columns: ["Used", "Picked Up", "Dropped"], tab: "Items", label: "Item" },
	mobs: { short: "m", columns: ["Killed", "Killed By"], tab: "Mobs", label: "Mob" },
};
const tabs = ["General", "Blocks", "Items", "Mobs"];
const tabMaps = [undefined, "blocks", "items", "mobs"];

const empty = () => ({ playtime: 0, mobKills: 0, playerKills: 0, deaths: 0, mined: 0, placed: 0, distance: 0, joins: 0 });

function duration(seconds) {
	const s = Math.floor(seconds ?? 0);
	const days = Math.floor(s / 86400);
	const hours = Math.floor((s % 86400) / 3600);
	const minutes = Math.floor((s % 3600) / 60);
	if (days) return `${days}d ${hours}h`;
	if (hours) return `${hours}h ${minutes}m`;
	return `${minutes}m ${s % 60}s`;
}

function distance(blocks) {
	const b = blocks ?? 0;
	return b >= 10000 ? `${(b / 1000).toFixed(1)} km` : `${Math.floor(b)} m`;
}

function hearts(damage) {
	return `${Math.floor((damage ?? 0) / 2).toLocaleString("en-US")} hearts`;
}

const number = (v) => Math.floor(v ?? 0).toLocaleString("en-US");
const formatted = (stat, value) => (stat.format ? stat.format(value) : number(value));
const shortId = (id) => (id.startsWith("minecraft:") ? id.slice(10) : id);
const nameOf = (id) =>
	id
		.slice(id.indexOf(":") + 1)
		.split("_")
		.map((w) => w.charAt(0).toUpperCase() + w.slice(1))
		.join(" ");

function stacksOf(event) {
	const stacks = [];
	try {
		const raw = event.items ?? event.item ?? event.itemStack;
		if (raw === undefined || raw === null) return stacks;
		const count = typeof raw.length === "number" ? raw.length : 1;
		for (let i = 0; i < count; i++) {
			try {
				const entry = typeof raw.length === "number" ? raw[i] : raw;
				const stack = entry?.typeId === "minecraft:item" ? entry.getComponent("minecraft:item")?.itemStack : entry;
				if (stack?.typeId && typeof stack.amount === "number") stacks.push(stack);
			} catch (e) {}
		}
	} catch (e) {}
	return stacks;
}

class StatsModule extends Module {
	constructor() {
		super(
			"Stats",
			"Tracks playtime, kills, deaths, blocks, items, mobs and distance for every player, like Java's statistics screen.",
			"Open it from the menu or with /es:stats. General shows time, combat, movement and item numbers, Blocks shows mined and placed per block, Items shows used, picked up and dropped per item and Mobs shows kills per mob. Also has top 10 leaderboards and an optional sidebar leaderboard.",
			false,
			"textures/ui/icon_book_writable",
		);
		this.settings = {
			showLeaderboards: {
				type: "toggle",
				label: "Show Leaderboards",
				tooltip: "Adds the top 10 players of every category to the General tab.",
			},
			sidebar: {
				type: "dropdown",
				label: "Sidebar Leaderboard",
				tooltip: "Shows one stat as a leaderboard on the right side of the screen for everyone.",
				options: ["Off", ...sidebarStats.map((stat) => stat.name)],
			},
		};
		this.isEnabled = true;
		this.showLeaderboards = true;
		this.sidebar = 0;
		this.sidebarShown = undefined;
		this.cache = new Map();
		this.mapCache = new Map();
		this.dirty = new Set();
		this.dirtyMaps = new Set();
		this.positions = new Map();
		this.versions = new Map();
		this.jumping = new Map();

		world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
			if (!initialSpawn || !this.tracking()) return;
			this.add(player, "joins", 1);
		});
		world.afterEvents.playerLeave.subscribe(({ playerId }) => {
			this.positions.delete(playerId);
			this.jumping.delete(playerId);
			this.save(playerId);
			this.cache.delete(playerId);
			this.mapCache.delete(playerId);
		});
		world.beforeEvents.playerBreakBlock.subscribe((event) => {
			if (!this.tracking()) return;
			try {
				const { player, block, itemStack } = event;
				const typeId = block.typeId;
				const location = { x: block.location.x, y: block.location.y, z: block.location.z };
				const dimension = block.dimension;
				const tool = itemStack?.getComponent("minecraft:durability") ? itemStack.typeId : undefined;
				system.runTimeout(() => {
					try {
						if (!player.isValid || dimension.getBlock(location)?.typeId === typeId) return;
					} catch (e) {
						return;
					}
					this.add(player, "mined", 1);
					this.count(player, "blocks", typeId, 0, 1);
					if (tool) {
						this.add(player, "itemsUsed", 1);
						this.count(player, "items", tool, 0, 1);
					}
				}, 2);
			} catch (e) {}
		});
		world.afterEvents.playerPlaceBlock.subscribe(({ player, block }) => {
			if (!this.tracking()) return;
			this.add(player, "placed", 1);
			try {
				this.count(player, "blocks", block.typeId, 1, 1);
			} catch (e) {}
		});
		world.afterEvents.itemUse.subscribe(({ source, itemStack }) => {
			if (this.tracking() && source?.typeId === "minecraft:player" && itemStack) this.used(source, itemStack);
		});
		world.afterEvents.itemCompleteUse.subscribe(({ source }) => {
			if (this.tracking() && source?.typeId === "minecraft:player") this.add(source, "consumed", 1);
		});
		world.afterEvents.entityHitEntity.subscribe(({ damagingEntity }) => {
			if (!this.tracking() || damagingEntity?.typeId !== "minecraft:player") return;
			try {
				const weapon = damagingEntity.getComponent("equippable")?.getEquipment(EquipmentSlot.Mainhand);
				if (weapon?.getComponent("minecraft:durability")) this.used(damagingEntity, weapon);
			} catch (e) {}
		});
		world.afterEvents.entityItemPickup.subscribe((event) => {
			if (!this.tracking() || event.entity?.typeId !== "minecraft:player") return;
			for (const item of stacksOf(event)) {
				this.add(event.entity, "itemsPickedUp", item.amount);
				this.count(event.entity, "items", item.typeId, 1, item.amount);
			}
		});
		world.afterEvents.entityItemDrop.subscribe((event) => {
			if (!this.tracking() || event.entity?.typeId !== "minecraft:player") return;
			for (const item of stacksOf(event)) {
				this.add(event.entity, "itemsDropped", item.amount);
				this.count(event.entity, "items", item.typeId, 2, item.amount);
			}
		});
		world.afterEvents.playerInventoryItemChange.subscribe(({ player, beforeItemStack, itemStack }) => {
			if (!this.tracking() || itemStack || !beforeItemStack) return;
			try {
				const durability = beforeItemStack.getComponent("minecraft:durability");
				if (durability && durability.maxDurability - durability.damage <= 2) this.add(player, "itemsBroken", 1);
			} catch (e) {}
		});
		world.afterEvents.entityHurt.subscribe(({ hurtEntity, damageSource, damage }) => {
			if (!this.tracking() || !(damage > 0) || !Number.isFinite(damage)) return;
			try {
				const max = hurtEntity?.getComponent("minecraft:health")?.effectiveMax;
				const counted = max > 0 ? Math.min(damage, max) : Math.min(damage, maxHit);
				if (hurtEntity?.typeId === "minecraft:player") this.add(hurtEntity, "damageTaken", counted);
				const attacker = damageSource?.damagingEntity;
				if (attacker?.typeId === "minecraft:player" && attacker.id !== hurtEntity?.id) this.add(attacker, "damageDealt", counted);
			} catch (e) {}
		});
		world.afterEvents.entityDie.subscribe(({ deadEntity, damageSource }) => {
			if (!this.tracking()) return;
			try {
				const killer = damageSource?.damagingEntity;
				if (deadEntity.typeId === "minecraft:player") {
					const data = this.load(deadEntity.id);
					this.add(deadEntity, "deaths", 1);
					data.lastDeathAt = data.playtime;
					if (killer && killer.id !== deadEntity.id) this.count(deadEntity, "mobs", killer.typeId, 1, 1);
				}
				if (killer?.typeId !== "minecraft:player" || killer.id === deadEntity.id) return;
				this.add(killer, deadEntity.typeId === "minecraft:player" ? "playerKills" : "mobKills", 1);
				this.count(killer, "mobs", deadEntity.typeId, 0, 1);
			} catch (e) {}
		});
		world.afterEvents.playerDimensionChange.subscribe(({ player, toDimension }) => {
			if (!this.tracking()) return;
			if (toDimension.id === "minecraft:nether") this.set(player, "visitedNether", 1);
			if (toDimension.id === "minecraft:the_end") this.set(player, "visitedEnd", 1);
		});

		system.runInterval(() => this.track(), 1);
	}

	tracking() {
		return this.isEnabled || moduleManager.modules.get("Achievements")?.isEnabled === true || moduleManager.modules.get("Villager Quests")?.isEnabled === true;
	}

	onUnload() {
		this.saveAll();
		this.removeSidebar();
	}

	removeSidebar() {
		this.sidebarShown = undefined;
		try {
			if (world.scoreboard.getObjective(sidebarId)) world.scoreboard.removeObjective(sidebarId);
		} catch (e) {}
	}

	updateSidebar() {
		const stat = sidebarStats[this.sidebar - 1];
		if (!stat) {
			if (this.sidebarShown !== undefined || world.scoreboard.getObjective(sidebarId)) this.removeSidebar();
			return;
		}
		let objective = world.scoreboard.getObjective(sidebarId);
		if (!objective || this.sidebarShown !== stat.key) {
			if (objective) world.scoreboard.removeObjective(sidebarId);
			objective = world.scoreboard.addObjective(sidebarId, `§e${stat.name}`);
			world.scoreboard.setObjectiveAtDisplaySlot(DisplaySlotId.Sidebar, { objective });
			this.sidebarShown = stat.key;
		}
		const ranked = [...this.allPlayers().values()]
			.filter((data) => data.name && data[stat.key] > 0)
			.sort((a, b) => b[stat.key] - a[stat.key])
			.slice(0, 10);
		const keep = new Set(ranked.map((data) => data.name));
		for (const participant of objective.getParticipants()) {
			if (!keep.has(participant.displayName)) objective.removeParticipant(participant);
		}
		for (const data of ranked) {
			const value = Math.min(2147483647, Math.floor(stat.value ? stat.value(data[stat.key]) : data[stat.key]));
			objective.setScore(data.name, value);
		}
	}

	tick() {
		if (system.currentTick % 100 === 0) {
			try {
				this.updateSidebar();
			} catch (e) {
				console.warn(`[Stats] Sidebar: ${e}`);
			}
		}
	}

	track() {
		if (!this.tracking()) return;
		const second = system.currentTick % 20 === 0;
		for (const player of world.getAllPlayers()) {
			try {
				const jumping = player.isJumping;
				if (jumping && !this.jumping.get(player.id)) this.add(player, "jumps", 1);
				this.jumping.set(player.id, jumping);
				if (!second) continue;
				this.add(player, "playtime", 1);
				if (player.isSneaking) this.add(player, "sneakTime", 1);
				const location = player.location;
				const data = this.load(player.id);
				if (data.lowestY === undefined || location.y < data.lowestY) this.set(player, "lowestY", Math.floor(location.y));
				const last = this.positions.get(player.id);
				this.positions.set(player.id, { x: location.x, y: location.y, z: location.z, dimension: player.dimension.id });
				if (!last || last.dimension !== player.dimension.id) continue;
				const moved = Math.hypot(location.x - last.x, location.y - last.y, location.z - last.z);
				if (moved <= 0.2 || moved >= 100) continue;
				this.add(player, "distance", moved);
				this.add(player, this.movement(player), moved);
			} catch (e) {}
		}
		if (system.currentTick % 1200 === 0) this.saveAll();
	}

	movement(player) {
		if (player.getComponent("riding")?.entityRidingOn) return "rode";
		if (player.isGliding || player.isFlying) return "flown";
		if (player.isSwimming || player.isInWater) return "swum";
		if (player.isClimbing) return "climbed";
		if (player.isFalling && !player.isOnGround) return "fallen";
		if (player.isSneaking) return "crouched";
		if (player.isSprinting) return "sprinted";
		return "walked";
	}

	load(playerId) {
		let data = this.cache.get(playerId);
		if (data) return data;
		data = empty();
		try {
			const raw = world.getDynamicProperty(keyPrefix + playerId);
			if (typeof raw === "string") Object.assign(data, JSON.parse(raw));
		} catch (e) {}
		for (const key of ["damageDealt", "damageTaken"]) {
			if (!Number.isFinite(data[key]) || data[key] > brokenDamage) data[key] = 0;
		}
		this.cache.set(playerId, data);
		return data;
	}

	loadMaps(playerId) {
		let all = this.mapCache.get(playerId);
		if (all) return all;
		all = {};
		const data = this.load(playerId);
		for (const [name, { short }] of Object.entries(maps)) {
			all[name] = {};
			const parts = data.parts?.[short] ?? 0;
			if (!parts) continue;
			try {
				let raw = "";
				for (let i = 0; i < parts; i++) raw += world.getDynamicProperty(`${mapPrefix}${playerId}:${short}:${i}`) ?? "";
				all[name] = JSON.parse(raw);
			} catch (e) {
				all[name] = {};
			}
		}
		this.mapCache.set(playerId, all);
		return all;
	}

	add(player, key, amount) {
		const data = this.load(player.id);
		data[key] = (data[key] ?? 0) + amount;
		data.name = player.name;
		this.dirty.add(player.id);
		this.versions.set(player.id, (this.versions.get(player.id) ?? 0) + 1);
	}

	set(player, key, value) {
		const data = this.load(player.id);
		if (data[key] === value) return;
		data[key] = value;
		this.dirty.add(player.id);
		this.versions.set(player.id, (this.versions.get(player.id) ?? 0) + 1);
	}

	count(player, map, typeId, column, amount) {
		if (!typeId) return;
		const all = this.loadMaps(player.id);
		const id = shortId(typeId);
		const row = all[map][id] ?? (all[map][id] = []);
		row[column] = (row[column] ?? 0) + amount;
		this.dirty.add(player.id);
		this.versions.set(player.id, (this.versions.get(player.id) ?? 0) + 1);
		this.dirtyMaps.add(player.id);
	}

	used(player, item) {
		this.add(player, "itemsUsed", 1);
		this.count(player, "items", item.typeId, 0, 1);
	}

	version(playerId) {
		return this.versions.get(playerId) ?? 0;
	}

	typeCount(playerId, map, typeId, column) {
		return this.loadMaps(playerId)[map][shortId(typeId)]?.[column] ?? 0;
	}

	sumWhere(playerId, map, column, test) {
		let total = 0;
		for (const [id, row] of Object.entries(this.loadMaps(playerId)[map])) if (test(id)) total += row[column] ?? 0;
		return total;
	}

	save(playerId) {
		if (!this.dirty.has(playerId)) return;
		const data = this.cache.get(playerId);
		if (!data) return;
		try {
			if (this.dirtyMaps.has(playerId)) {
				const all = this.mapCache.get(playerId);
				data.parts ??= {};
				for (const [name, { short }] of Object.entries(maps)) {
					const raw = JSON.stringify(all?.[name] ?? {});
					const count = Math.max(1, Math.ceil(raw.length / partSize));
					for (let i = 0; i < count; i++) world.setDynamicProperty(`${mapPrefix}${playerId}:${short}:${i}`, raw.slice(i * partSize, (i + 1) * partSize));
					for (let i = count; i < (data.parts[short] ?? 0); i++) world.setDynamicProperty(`${mapPrefix}${playerId}:${short}:${i}`, undefined);
					data.parts[short] = count;
				}
				this.dirtyMaps.delete(playerId);
			}
			world.setDynamicProperty(keyPrefix + playerId, JSON.stringify(data));
			this.dirty.delete(playerId);
		} catch (e) {
			console.warn(`[Stats] Could not save the stats of ${data.name}: ${e}`);
		}
	}

	saveAll() {
		for (const playerId of [...this.dirty]) this.save(playerId);
	}

	allPlayers() {
		const all = new Map();
		for (const id of world.getDynamicPropertyIds()) {
			if (!id.startsWith(keyPrefix)) continue;
			const playerId = id.slice(keyPrefix.length);
			all.set(playerId, this.load(playerId));
		}
		for (const [playerId, data] of this.cache) all.set(playerId, data);
		return all;
	}

	generalPages(player) {
		const mine = this.load(player.id);
		const value = (row) => (row.value ? row.value(mine) : number(mine[row.key]));
		const first = [];
		general.forEach((section) => {
			first.push({ header: section.header });
			for (const row of section.rows) first.push({ cols: [`§7${row.name}`, "", "", `§f${value(row)}`] });
		});
		const extra = [];
		const achievements = moduleManager.modules.get("Achievements");
		if (achievements?.isEnabled && typeof achievements.summary === "function") {
			const { done, total } = achievements.summary(player);
			extra.push({ cols: ["§7Achievements Unlocked", "", "", `§f${done}/${total}`] });
		}
		if (moduleManager.modules.get("Villager Quests")?.isEnabled) extra.push({ cols: ["§7Villager Quests Done", "", "", `§f${number(mine.questsDone)}`] });
		if (extra.length) first.push({ header: "Progress" }, ...extra);
		const pages = [{ left: "General", rows: first }];
		if (!this.showLeaderboards) return pages;
		const all = [...this.allPlayers()];
		for (const stat of stats) {
			const ranked = all.filter(([, data]) => data[stat.key] > 0).sort((a, b) => b[1][stat.key] - a[1][stat.key]);
			const rows = [{ header: `Top 10: ${stat.name}` }];
			ranked.slice(0, 10).forEach(([id, data], k) => {
				const color = k === 0 ? "§6" : k === 1 ? "§f" : k === 2 ? "§c" : "§7";
				rows.push({ cols: [`${color}${k + 1}. §f${data.name ?? "Unknown"}${id === player.id ? " §a(you)" : ""}`, "", "", `§e${formatted(stat, data[stat.key])}`] });
			});
			if (ranked.length === 0) rows.push({ line: "§7Nobody has any yet." });
			const rank = ranked.findIndex(([id]) => id === player.id);
			rows.push({ line: rank >= 0 ? `§7Your rank: §f#${rank + 1} §7of ${ranked.length} §8- §e${formatted(stat, mine[stat.key])}` : "§7You are not ranked yet." });
			pages.push({ left: "Top 10", rows });
		}
		return pages;
	}

	tablePages(player, mapName, sort) {
		const info = maps[mapName];
		const entries = Object.entries(this.loadMaps(player.id)[mapName]);
		const column = sort % (info.columns.length + 1);
		entries.sort((a, b) => {
			if (column === 0) return nameOf(a[0]).localeCompare(nameOf(b[0]));
			return (b[1][column - 1] ?? 0) - (a[1][column - 1] ?? 0) || nameOf(a[0]).localeCompare(nameOf(b[0]));
		});
		const place = (values) => {
			const cols = ["", "", "", ""];
			values.forEach((v, i) => (cols[4 - values.length + i] = v));
			return cols;
		};
		const head = (name, i) => (i === column ? `§e${name}` : `§7${name}`);
		const header = { button: [head(info.label, 0), ...place(info.columns.map((c, i) => head(c, i + 1))).slice(1)], id: "sort" };
		const pages = [];
		for (let i = 0; i < Math.max(1, entries.length); i += rowsPerPage) {
			const rows = i === 0 ? [{ line: "§8Press the title row to change the sorting." }, header] : [header];
			for (const [id, row] of entries.slice(i, i + rowsPerPage)) {
				rows.push({ cols: [`§f${nameOf(id)}`, ...place(info.columns.map((c, k) => `§f${number(row[k])}`)).slice(1)] });
			}
			if (entries.length === 0) rows.push({ line: "§7Nothing yet." });
			pages.push({ left: info.tab, rows });
		}
		return pages;
	}

	async openScreen(player, back, tab = 0, page = 0, sort = 1) {
		this.saveAll();
		const mapName = tabMaps[tab];
		const pages = mapName ? this.tablePages(player, mapName, sort) : this.generalPages(player);
		const p = Math.max(0, Math.min(pages.length - 1, page));
		const shown = pages[p];
		const result = await showTabbed(player, {
			title: "Statistics",
			tabs,
			tab,
			left: shown.left,
			right: `${p + 1}/${pages.length}`,
			prev: p > 0,
			next: p < pages.length - 1,
			rows: shown.rows,
		});
		if (!result) return;
		switch (result.type) {
			case "closed":
				return back?.();
			case "tab":
				return this.openScreen(player, back, result.index, 0, 1);
			case "prev":
				if (p > 0) return this.openScreen(player, back, tab, p - 1, sort);
			case "next":
				if (p < pages.length - 1) return this.openScreen(player, back, tab, p + 1, sort);
			case "row":
				return this.openScreen(player, back, tab, 0, sort + 1);
		}
	}
}

const statsModule = new StatsModule();
moduleManager.registerModule(statsModule);

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
	customCommandRegistry.registerCommand(
		{
			name: "es:stats",
			description: "Shows your statistics and the leaderboards.",
			permissionLevel: CommandPermissionLevel.Any,
			cheatsRequired: false,
		},
		(origin) => {
			const player = origin.sourceEntity;
			if (player?.typeId !== "minecraft:player") return;
			system.run(() => {
				if (!statsModule.isEnabled) return CTsAPI.msg.sendErrorMessage(player, "§cThe Stats module is currently disabled.");
				statsModule.openScreen(player);
			});
		},
	);
});
