import { BlockStates, GameMode, system, world } from "@minecraft/server";
import { Module, moduleManager } from "../mainCore.js";

const itemId = "es:block_rotator";
const turnStates = ["minecraft:cardinal_direction", "minecraft:facing_direction", "facing_direction", "minecraft:block_face", "pillar_axis", "weirdo_direction", "direction", "ground_sign_direction", "rail_direction", "orientation"];
const flipStates = ["upside_down_bit", "minecraft:vertical_half", "top_slot_bit"];
const blockedStates = ["upper_block_bit", "head_piece_bit"];
const blockedIds = ["minecraft:piston_arm_collision", "minecraft:sticky_piston_arm_collision", "minecraft:moving_block", "minecraft:end_portal_frame", "minecraft:bedrock", "minecraft:command_block", "minecraft:structure_block", "minecraft:jigsaw", "minecraft:portal", "minecraft:end_gateway", "minecraft:repeating_command_block", "minecraft:chain_command_block"];

function cycle(block, names) {
	const permutation = block.permutation;
	const states = permutation.getAllStates();
	for (const name of names) {
		if (!(name in states)) continue;
		const values = BlockStates.get(name)?.validValues ?? [];
		const start = values.indexOf(states[name]);
		for (let k = 1; k < values.length; k++) {
			try {
				block.setPermutation(permutation.withState(name, values[(start + k) % values.length]));
				return true;
			} catch (e) {}
		}
	}
	return false;
}

class BlockRotatorModule extends Module {
	constructor() {
		super(
			"Block Rotator",
			"A craftable wrench that turns blocks.",
			"Craft a Block Rotator (iron and copper) and use it on a block to turn it: stairs, logs, observers, pumpkins, signs, rails and more. Sneak and use it to flip stairs and slabs upside down. Containers, doors, beds and pistons that are pushed out can't be turned.",
			false,
			"textures/items/es_tools/block_rotator",
		);
		this.settings = {};
		this.isEnabled = true;
	}

	rotate(player, block) {
		if (!block?.isValid || (blockedIds.includes(block.typeId) && player.getGameMode() != GameMode.Creative)) return this.refuse(player);
		if (player.getGameMode() === GameMode.Adventure) return this.refuse(player);
		const states = block.permutation.getAllStates();
		if (blockedStates.some((name) => name in states) || /[:_](door|bed)$/.test(block.typeId) || block.getComponent("inventory")) return this.refuse(player);
		const turned = player.isSneaking ? cycle(block, flipStates) : cycle(block, turnStates);
		if (!turned) return this.refuse(player);
		CTsAPI.utils.playSound(player, "block.itemframe.rotate_item", { volume: 0.8 }, block);
	}

	refuse(player) {
		CTsAPI.utils.actionBar(player, "§7This block can't be turned.");
		CTsAPI.utils.playSound(player, "random.click", { volume: 0.5, pitch: 0.6 });
	}
}

const blockRotatorModule = new BlockRotatorModule();
moduleManager.registerModule(blockRotatorModule);

world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
	if (event.itemStack?.typeId !== itemId) return;
	event.cancel = true;
	if (!event.isFirstEvent) return;
	const { player, block } = event;
	system.run(() => {
		if (!blockRotatorModule.isEnabled) return CTsAPI.msg.sendErrorMessage(player, "§cThe Block Rotator module is currently disabled.");
		try {
			blockRotatorModule.rotate(player, block);
		} catch (e) {
			console.warn(`[Block Rotator] ${e}`);
		}
	});
});
