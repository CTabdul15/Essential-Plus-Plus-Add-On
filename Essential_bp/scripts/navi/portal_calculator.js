import { system } from "@minecraft/server";
import { Module, moduleManager } from "../mainCore.js";

const itemId = "es:portal_calculator";
const cooldownTicks = 10;

const coords = (x, y, z) => `§f${Math.floor(x)} ${Math.floor(y)} ${Math.floor(z)}`;

class PortalCalculatorModule extends Module {
	constructor() {
		super(
			"Portal Calculator",
			"A craftable device that tells you where to build the matching nether portal.",
			"Craft a Portal Calculator (obsidian and a compass) and use it. In the Overworld it shows the Nether coordinates for your position (divided by 8), in the Nether the Overworld coordinates (times 8). Build your second portal there and the two link up.",
			false,
			"textures/items/es_tools/portal_calculator",
		);
		this.settings = {};
		this.isEnabled = true;
		this.nextUse = new Map();
	}

	use(player, item) {
		const cooldown = item?.getComponent("minecraft:cooldown");
		if (cooldown) {
			const remaining = cooldown.getCooldownTicksRemaining(player);
			if (remaining > 0 && remaining < cooldown.cooldownTicks - 2) return;
			if (remaining === 0) cooldown.startCooldown(player);
		}
		const { x, y, z } = player.location;
		const dimension = player.dimension.id;
		let text;
		if (dimension === "minecraft:overworld") text = `§7Overworld ${coords(x, y, z)} §8» §cNether ${coords(x / 8, Math.min(Math.max(y, 1), 120), z / 8)}`;
		else if (dimension === "minecraft:nether") text = `§cNether ${coords(x, y, z)} §8» §aOverworld ${coords(x * 8, y, z * 8)}`;
		else text = "§7Nether portals don't work in the End.";
		CTsAPI.utils.actionBar(player, text);
		player.sendMessage(`§8[§5Portal Calculator§8] ${text}`);
		CTsAPI.utils.playSound(player, "portal.trigger", { volume: 0.15, pitch: 1.6 });
	}
}

const portalCalculatorModule = new PortalCalculatorModule();
moduleManager.registerModule(portalCalculatorModule);

system.beforeEvents.startup.subscribe(({ itemComponentRegistry }) => {
	itemComponentRegistry.registerCustomComponent(itemId, {
		onUse: ({ source,itemStack }) => {
			if (source?.typeId !== "minecraft:player") return;
			system.run(() => {
				if (!portalCalculatorModule.isEnabled) return CTsAPI.msg.sendErrorMessage(source, "§cThe Portal Calculator module is currently disabled.");
				try {
					portalCalculatorModule.use(source, itemStack);
				} catch (e) {
					console.warn(`[Portal Calculator] ${e}`);
				}
			});
		},
	});
});
