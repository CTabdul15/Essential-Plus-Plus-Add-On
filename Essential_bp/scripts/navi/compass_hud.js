import { CommandPermissionLevel, EquipmentSlot, system, world } from "@minecraft/server";
import { Module, moduleManager } from "../mainCore.js";
import { onHudReset, sendHud } from "../ui/hud_channel.js";

const hudPrefix = "§e§s§h";
const detailsPrefix = "§e§s§d";
const hiddenKey = "es:compassHudOff";
const homesKey = "essential++:homes";
const compassItems = new Set(["minecraft:compass", "minecraft:recovery_compass", "minecraft:lodestone_compass"]);
const waystonePrefix = "es:waystone:";
const glyph = (code) => String.fromCharCode(0xe500 + code);
const ribbon = { empty: glyph(0x00), minor: glyph(0x01), major: glyph(0x02), left: glyph(0x0b), right: glyph(0x0c) };
const cardinals = { 0: glyph(0x05), 90: glyph(0x06), 180: glyph(0x03), 270: glyph(0x04) };
const markers = { grave: glyph(0x07), home: glyph(0x08), waystone: glyph(0x09), bed: glyph(0x0a) };
const icons = { grave: glyph(0x10), home: glyph(0x11), waystone: glyph(0x12), bed: glyph(0x13) };
const cells = 25;
const degreesPerCell = 5;

const yawTo = (from, to) => (Math.atan2(-(to.x - from.x), to.z - from.z) * 180) / Math.PI;
const wrap = (angle) => ((((angle + 180) % 360) + 360) % 360) - 180;

function readJson(raw, fallback) {
	try {
		return typeof raw === "string" ? JSON.parse(raw) : fallback;
	} catch (e) {
		return fallback;
	}
}

function meters(value) {
	if (value >= 1000) return `${(value / 1000).toFixed(1)}km`;
	const step = value < 20 ? 1 : value < 100 ? 5 : 10;
	return `${Math.round(value / step) * step}m`;
}

class CompassHudModule extends Module {
	constructor() {
		super(
			"Compass HUD",
			"Shows the direction and distance to your gravestone, homes, waystones and spawn at the top of the screen.",
			"A small bar at the top of the screen shows where you are facing and markers for your gravestones, homes, waystones and spawn. Below it you see the name and distance of the markers you are looking at. Use /es:compass to hide or show it for yourself. By default it only shows while you hold a compass.",
			false,
			"textures/items/compass_item",
		);
		this.settings = {
			onlyWithCompass: { type: "toggle", label: "Only While Holding a Compass", tooltip: "Only shows the HUD while you hold a compass in your hand or offhand. Turn it off to always show it." },
			showGraves: { type: "toggle", label: "Show Gravestones", tooltip: "Shows your gravestones." },
			showHomes: { type: "toggle", label: "Show Homes", tooltip: "Shows your homes." },
			showWaystones: { type: "toggle", label: "Show Waystones", tooltip: "Shows public waystones and your own private ones." },
			maxDistance: { type: "slider", label: "Max Distance (blocks)", tooltip: "Homes and waystones farther away than this are not shown. Gravestones and spawn are always shown.", min: 100, max: 10000, step: 100 },
			showSpawn: { type: "toggle", label: "Show Spawn", tooltip: "Shows your bed or the world spawn." },
			showCoordinates: { type: "toggle", label: "Show Coordinates", tooltip: "Adds your coordinates to the bar." },
			runInterval: { type: "slider", label: "Update Interval", tooltip: "How often the compass updates (in ticks).", min: 1, max: 20, step: 1 },
		};
		this.isEnabled = true;
		this.runInterval = 4;
		this.onlyWithCompass = false;
		this.showGraves = true;
		this.showHomes = true;
		this.showWaystones = true;
		this.showSpawn = false;
		this.showCoordinates = false;
		this.maxDistance = 2000;
		this.sent = new Map();

		world.afterEvents.playerSpawn.subscribe(({ player }) => this.sent.delete(player.id));
		onHudReset((player) => this.sent.delete(player.id));
		world.afterEvents.playerLeave.subscribe(({ playerId }) => this.sent.delete(playerId));
	}

	onUnload() {
		for (const player of world.getAllPlayers()) this.send(player, "", true);
		this.sent.clear();
	}

	tick() {
		if (system.currentTick % this.runInterval !== 0) return;
		const waystones = this.showWaystones ? this.waystones() : [];
		for (const player of world.getAllPlayers()) {
			let text = "";
			try {
				if (player.getDynamicProperty(hiddenKey) !== true && (!this.onlyWithCompass || this.holdsCompass(player))) text = this.build(player, waystones);
			} catch (e) {
				text = "";
			}
			this.send(player, text);
		}
	}

	holdsCompass(player) {
		const equippable = player.getComponent("equippable");
		return compassItems.has(equippable?.getEquipment(EquipmentSlot.Mainhand)?.typeId) || compassItems.has(equippable?.getEquipment(EquipmentSlot.Offhand)?.typeId);
	}

	send(player, text, force) {
		const last = this.sent.get(player.id);
		if (!force && last === text) return;
		if (last === undefined && text === "") {
			this.sent.set(player.id, text);
			return;
		}
		this.sent.set(player.id, text);
		const [strip, details = ""] = text.split("\n");
		sendHud(player, "compass", hudPrefix + strip, { subtitle: detailsPrefix + details, fadeInDuration: 10, stayDuration: 70, fadeOutDuration: 20 }, () => player.runCommand("title @s times 10 70 20"));
	}

	waystones() {
		const list = [];
		for (const id of world.getDynamicPropertyIds()) {
			if (!id.startsWith(waystonePrefix)) continue;
			const rest = id.slice(waystonePrefix.length);
			const split = rest.lastIndexOf(":");
			const [x, y, z] = rest.slice(split + 1).split(",").map(Number);
			const data = readJson(world.getDynamicProperty(id), {});
			list.push({ dimension: rest.slice(0, split), x: x + 0.5, y, z: z + 0.5, name: data.name || "Waystone", public: data.public === true, owner: data.plr });
		}
		return list;
	}

	targets(player) {
		const here = player.location;
		const dimension = player.dimension.id;
		const inRange = (t) => t.dimension === dimension && Math.hypot(t.x - here.x, t.z - here.z) <= this.maxDistance;
		const found = [];
		if (this.showGraves) {
			const graves = moduleManager.modules.get("Gravestone")?.graves;
			for (const grave of graves ? graves.values() : []) {
				if (grave.ownerId === player.id && grave.dimensionId === dimension) found.push({ dimension, x: grave.x + 0.5, z: grave.z + 0.5, kind: "grave", label: "§cGrave" });
			}
		}
		if (this.showHomes) {
			for (const [name, home] of Object.entries(readJson(player.getDynamicProperty(homesKey), {}))) {
				const target = { dimension: home.dimension, x: home.x, z: home.z, kind: "home", label: `§a${name}` };
				if (inRange(target)) found.push(target);
			}
		}
		if (this.showWaystones) {
			for (const stone of this._waystones ?? []) {
				if ((stone.public || stone.owner === player.id) && inRange(stone)) found.push({ ...stone, kind: "waystone", label: `§d${stone.name}` });
			}
		}
		if (this.showSpawn) {
			const bed = player.getSpawnPoint();
			if (bed) found.push({ dimension: bed.dimension.id, x: bed.x + 0.5, z: bed.z + 0.5, kind: "bed", label: "§eBed" });
			else {
				const spawn = world.getDefaultSpawnLocation();
				found.push({ dimension: "minecraft:overworld", x: spawn.x + 0.5, z: spawn.z + 0.5, kind: "bed", label: "§eSpawn" });
			}
		}
		return found.filter((t) => t.dimension === dimension);
	}

	build(player, waystones) {
		this._waystones = waystones;
		const yaw = player.getRotation().y;
		const here = player.location;
		const half = Math.floor(cells / 2);
		const strip = [];
		for (let k = 0; k < cells; k++) {
			const heading = (((Math.round(yaw / degreesPerCell) + k - half) * degreesPerCell) % 360 + 360) % 360;
			if (cardinals[heading]) strip.push(cardinals[heading]);
			else if (heading % 45 === 0) strip.push(ribbon.major);
			else if (heading % 15 === 0) strip.push(ribbon.minor);
			else strip.push(ribbon.empty);
		}
		const targets = this.targets(player).map((target) => {
			const relative = wrap(yawTo(here, target) - yaw);
			return { ...target, away: Math.hypot(target.x - here.x, target.z - here.z), relative, cell: Math.round(relative / degreesPerCell) + half };
		});
		for (const target of [...targets].sort((a, b) => b.away - a.away)) {
			if (target.cell < 0) strip[0] = ribbon.left;
			else if (target.cell >= cells) strip[cells - 1] = ribbon.right;
			else strip[target.cell] = markers[target.kind];
		}
		const visible = targets.filter((t) => t.cell >= 0 && t.cell < cells).sort((a, b) => Math.abs(a.relative) - Math.abs(b.relative) || a.away - b.away);
		const shown = visible.length ? visible.slice(0, 2) : [...targets].sort((a, b) => a.away - b.away).slice(0, 1);
		const details = shown.map((target) => `${icons[target.kind]} ${target.label} §7${meters(target.away)}`);
		if (this.showCoordinates) details.push(`§7${Math.floor(here.x)} ${Math.floor(here.y)} ${Math.floor(here.z)}`);
		return `§f${strip.join("")}` + (details.length ? `\n${details.join("§r    ")}` : "");
	}
}

const compassHudModule = new CompassHudModule();
moduleManager.registerModule(compassHudModule);

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
	customCommandRegistry.registerCommand(
		{
			name: "es:compass",
			description: "Hides or shows the Compass HUD for you.",
			permissionLevel: CommandPermissionLevel.Any,
			cheatsRequired: false,
		},
		(origin) => {
			const player = origin.sourceEntity;
			if (player?.typeId !== "minecraft:player") return;
			system.run(() => {
				if (!compassHudModule.isEnabled) return CTsAPI.msg.sendErrorMessage(player, "§cThe Compass HUD module is currently disabled.");
				const hidden = player.getDynamicProperty(hiddenKey) !== true;
				player.setDynamicProperty(hiddenKey, hidden);
				CTsAPI.msg.sendInfoMessage(player, hidden ? "§7Compass HUD §chidden§7." : "§7Compass HUD §ashown§7.");
			});
		},
	);
});
