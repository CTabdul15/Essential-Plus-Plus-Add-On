import { CommandPermissionLevel, PlayerPermissionLevel, system, world } from "@minecraft/server";
import { Module, moduleManager } from "../mainCore.js";
import { showPagedText } from "../ui/essential_ui.js";

const dimensionNames = { "minecraft:overworld": "Overworld", "minecraft:nether": "Nether", "minecraft:the_end": "The End" };

function prettyId(typeId) {
	return typeId
		.slice(typeId.indexOf(":") + 1)
		.split("_")
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join(" ");
}

const isOperator = (player) => player.playerPermissionLevel === PlayerPermissionLevel.Operator;

class LagMonitorModule extends Module {
	constructor() {
		super(
			"Lag Monitor",
			"Finds the chunks with the most entities.",
			"Operators can use /es:lag to see how many entities are loaded, which kinds there are the most of and which chunks hold the most entities. The module can also warn operators when a chunk gets too full.",
			false,
			"textures/ui/timer",
		);
		this.settings = {
			warnThreshold: {
				type: "slider",
				label: "Warn Operators At",
				min: 0,
				max: 1000,
				step: 50,
				tooltip: "Warns operators in chat when one chunk has this many entities. 0 turns the warning off.",
			},
		};
		this.isEnabled = true;
		this.warnThreshold = 300;
		this.warned = new Map();
	}

	tick() {
		if (!this.warnThreshold || system.currentTick % 600 !== 0) return;
		const operators = world.getAllPlayers().filter(isOperator);
		if (!operators.length) return;
		const now = Date.now();
		for (const chunk of this.scan().chunks) {
			if (chunk.count < this.warnThreshold) break;
			const last = this.warned.get(chunk.key);
			if (last && now - last < 300000) continue;
			this.warned.set(chunk.key, now);
			for (const player of operators) {
				player.sendMessage(`§6[Lag Monitor] §f${chunk.count} §7entities in one chunk at §f${chunk.x} ${chunk.z} §7(${chunk.dimension}) §8- §7mostly §f${chunk.top[0][0]}§7. Use §f/es:lag §7for details.`);
			}
		}
	}

	scan() {
		const chunks = new Map();
		const types = new Map();
		const dimensions = [];
		for (const id of Object.keys(dimensionNames)) {
			let entities;
			try {
				entities = world.getDimension(id).getEntities({});
			} catch (e) {
				continue;
			}
			dimensions.push({ name: dimensionNames[id], count: entities.length });
			for (const entity of entities) {
				let location;
				try {
					location = entity.location;
				} catch (e) {
					continue;
				}
				const cx = Math.floor(location.x) >> 4;
				const cz = Math.floor(location.z) >> 4;
				const key = `${id}|${cx}|${cz}`;
				let chunk = chunks.get(key);
				if (!chunk) {
					chunk = { key, dimension: dimensionNames[id], x: cx * 16 + 8, z: cz * 16 + 8, count: 0, types: new Map() };
					chunks.set(key, chunk);
				}
				const name = prettyId(entity.typeId);
				chunk.count++;
				chunk.types.set(name, (chunk.types.get(name) ?? 0) + 1);
				types.set(name, (types.get(name) ?? 0) + 1);
			}
		}
		const sorted = [...chunks.values()].sort((a, b) => b.count - a.count);
		for (const chunk of sorted) chunk.top = [...chunk.types].sort((a, b) => b[1] - a[1]);
		return { dimensions, chunks: sorted, types: [...types].sort((a, b) => b[1] - a[1]) };
	}

	pages() {
		const { dimensions, chunks, types } = this.scan();
		const total = dimensions.reduce((sum, entry) => sum + entry.count, 0);
		const pages = [
			{
				title: "Lag Monitor",
				sections: [
					{
						header: "§bLoaded Entities",
						lines: [`§7Total: §f${total}`, ...dimensions.map((entry) => `§7${entry.name}: §f${entry.count}`), `§7Players online: §f${world.getAllPlayers().length}`],
					},
					{
						header: "§eMost Common",
						lines: types.length ? types.slice(0, 10).map(([name, count], k) => `§7${k + 1}. §f${name} §8- §e${count}`) : ["§7No entities are loaded."],
					},
				],
			},
		];
		const busiest = chunks.slice(0, 10);
		for (let start = 0; start < busiest.length; start += 5) {
			pages.push({
				title: "Busiest Chunks",
				sections: busiest.slice(start, start + 5).map((chunk, k) => ({
					header: `§${start + k === 0 ? "c" : "e"}#${start + k + 1} §f${chunk.count} §7entities`,
					lines: [`§7At §f${chunk.x} ${chunk.z} §7(${chunk.dimension})`, `§7${chunk.top.slice(0, 3).map(([name, count]) => `§f${name} §8x${count}`).join("§7, ")}`],
				})),
			});
		}
		return pages;
	}
}

const lagMonitorModule = new LagMonitorModule();
moduleManager.registerModule(lagMonitorModule);

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
	customCommandRegistry.registerCommand(
		{
			name: "es:lag",
			description: "Shows the loaded entities and the chunks with the most entities.",
			permissionLevel: CommandPermissionLevel.GameDirectors,
			cheatsRequired: false,
		},
		(origin) => {
			const player = origin.sourceEntity;
			if (player?.typeId !== "minecraft:player") return;
			system.run(() => {
				if (!lagMonitorModule.isEnabled) return CTsAPI.msg.sendErrorMessage(player, "§cThe Lag Monitor module is currently disabled.");
				showPagedText(player, lagMonitorModule.pages());
			});
		},
	);
});
