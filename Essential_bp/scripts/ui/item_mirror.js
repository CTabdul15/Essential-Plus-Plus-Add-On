import { system, world } from "@minecraft/server";

const ghostName = "§e§s§g§h§o§s§t§r";

function clearGhosts(player) {
	const container = player.getComponent("inventory")?.container;
	if (!container) return;
	for (let k = 0; k < container.size; k++) {
		try {
			if (container.getItem(k)?.nameTag === ghostName) container.setItem(k, undefined);
		} catch (e) {}
	}
}

world.afterEvents.playerSpawn.subscribe(({ player }) => system.runTimeout(() => player.isValid && clearGhosts(player), 5));
