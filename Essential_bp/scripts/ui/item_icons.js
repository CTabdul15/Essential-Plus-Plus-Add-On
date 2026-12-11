import { BlockPermutation } from "@minecraft/server";
import { blockIcons } from "./block_icons.js";

const exact = {
	"es:portal_calculator": "textures/items/es_tools/portal_calculator",
	"es:biome_locator": "textures/items/es_tools/biome_locator",
	"es:block_rotator": "textures/items/es_tools/block_rotator",
	"es:enchanted_book": "textures/items/book_enchanted",
	"es:arcane_enchanting_table": "textures/blocks/arcane_table/arcane_table_top",
	"es:xp_tome": "textures/items/xp_tome/xp_tome",
	"minecraft:turtle_helmet": "textures/items/turtle_helmet",
	"minecraft:elytra": "textures/items/elytra",
	"minecraft:shield": "textures/ui/es_shield_icon",
	"minecraft:totem_of_undying": "textures/items/totem",
	"minecraft:arrow": "textures/items/arrow",
	"minecraft:firework_rocket": "textures/items/fireworks",
	"minecraft:filled_map": "textures/items/map_filled",
	"minecraft:empty_map": "textures/items/map_empty",
	"minecraft:map": "textures/items/map_empty",
	"minecraft:nautilus_shell": "textures/items/nautilus",
	"minecraft:compass": "textures/items/compass_item",
	"minecraft:recovery_compass": "textures/items/recovery_compass_item",
	"minecraft:lodestone_compass": "textures/items/lodestonecompass_item",
	"minecraft:clock": "textures/items/clock_item",
	"minecraft:bow": "textures/items/bow_standby",
	"minecraft:crossbow": "textures/items/crossbow_standby",
	"minecraft:fishing_rod": "textures/items/fishing_rod_uncast",
	"minecraft:carrot_on_a_stick": "textures/items/carrot_on_a_stick",
	"minecraft:warped_fungus_on_a_stick": "textures/items/warped_fungus_on_a_stick",
	"minecraft:torch": "textures/blocks/torch_on",
	"minecraft:soul_torch": "textures/blocks/soul_torch",
	"minecraft:redstone_torch": "textures/blocks/redstone_torch_on",
	"minecraft:copper_torch": "textures/blocks/copper_torch",
	"minecraft:lantern": "textures/items/lantern",
	"minecraft:soul_lantern": "textures/items/soul_lantern",
	"minecraft:campfire": "textures/items/campfire",
	"minecraft:soul_campfire": "textures/items/soul_campfire",
	"minecraft:glowstone": "textures/blocks/glowstone",
	"minecraft:prismarine": "textures/blocks/prismarine_rough",
	"minecraft:shroomlight": "textures/blocks/shroomlight",
	"minecraft:beacon": "textures/blocks/beacon",
	"minecraft:lit_pumpkin": "textures/blocks/pumpkin_face_on",
	"minecraft:carved_pumpkin": "textures/blocks/pumpkin_face_off",
	"minecraft:lava_bucket": "textures/items/bucket_lava",
	"minecraft:water_bucket": "textures/items/bucket_water",
	"minecraft:bucket": "textures/items/bucket_empty",
	"minecraft:glow_lichen": "textures/blocks/glow_lichen",
	"minecraft:end_rod": "textures/blocks/end_rod",
	"minecraft:ochre_froglight": "textures/blocks/ochre_froglight_side",
	"minecraft:verdant_froglight": "textures/blocks/verdant_froglight_side",
	"minecraft:pearlescent_froglight": "textures/blocks/pearlescent_froglight_side",
	"minecraft:enchanting_table": "textures/blocks/enchanting_table_top",
	"minecraft:cobblestone": "textures/blocks/cobblestone",
	"minecraft:dirt": "textures/blocks/dirt",
	"minecraft:stone": "textures/blocks/stone",
	"minecraft:golden_apple": "textures/items/apple_golden",
	"minecraft:enchanted_golden_apple": "textures/items/apple_golden",
	"minecraft:cooked_beef": "textures/items/beef_cooked",
	"minecraft:beef": "textures/items/beef_raw",
	"minecraft:cooked_porkchop": "textures/items/porkchop_cooked",
	"minecraft:porkchop": "textures/items/porkchop_raw",
	"minecraft:cooked_chicken": "textures/items/chicken_cooked",
	"minecraft:chicken": "textures/items/chicken_raw",
	"minecraft:bread": "textures/items/bread",
	"minecraft:emerald": "textures/items/emerald",
	"minecraft:diamond": "textures/items/diamond",
	"minecraft:experience_bottle": "textures/items/experience_bottle",
	"minecraft:spyglass": "textures/items/spyglass",
	"minecraft:writable_book": "textures/items/book_writable",
	"minecraft:book": "textures/items/book_normal",
	"es:menu": "textures/items/menu",
	"es:flashlight": "textures/items/flashlight",
	"es:flashlight_on": "textures/items/flashlight_on",
	"es:fake_blocks_goggles": "textures/items/fake_blocks_goggles",
	"es:excavator_hat": "textures/items/excavator_hat",
	"es:netherite_helmet_with_light": "textures/items/netheriteHelmetWithLight",
	"es:diamond_helmet_with_light": "textures/items/diamondHelmetWithLight",
	"es:gold_helmet_with_light": "textures/items/goldHelmetWithLight",
	"es:iron_helmet_with_light": "textures/items/ironHelmetWithLight",
	"es:chain_helmet_with_light": "textures/items/chainHelmetWithLight",
	"es:copper_helmet_with_light": "textures/items/copperHelmetWithLight",
	"es:leather_helmet_with_light": "textures/items/notLeatherHelmetWithLight",
	"es:warpstone": "textures/items/warpstone",
	"es:bound_scroll": "textures/items/bound_scroll",
	"es:unbound_scroll": "textures/items/unbound_scroll",
	"es:sorter": "textures/items/sorter",
	"es:xp_tome": "textures/items/xp_tome/xp_tome",
	"es:padlock": "textures/items/padlock/padlock",
};

const materials = { leather: "leather", chainmail: "chainmail", iron: "iron", golden: "gold", diamond: "diamond", netherite: "netherite", copper: "copper" };
const toolMaterials = { wooden: "wood", stone: "stone", iron: "iron", golden: "gold", diamond: "diamond", netherite: "netherite", copper: "copper" };

export function itemIcon(item) {
	const id = item?.typeId;
	if (!id) return "";
	if (id === "minecraft:elytra") {
		const durability = item.getComponent("minecraft:durability");
		if (durability && durability.maxDurability - durability.damage <= 1) return "textures/items/broken_elytra";
	}
	if (exact[id]) return exact[id];
	const [namespace, name] = id.includes(":") ? id.split(":") : ["minecraft", id];
	if (namespace === "es") {
		let match = name.match(/^backpack_(leather|copper|iron|gold|diamond|netherite)$/);
		if (match) return `textures/items/backpack/backpack_${match[1]}`;
		match = name.match(/^(wooden|stone|iron|copper|golden|diamond|netherite)_aiot$/);
		if (match) return `textures/items/AIOTs/${match[1]}_aiots`;
		return "";
	}
	if (namespace !== "minecraft") return "";
	let match = name.match(/^(leather|chainmail|iron|golden|diamond|netherite|copper)_(helmet|chestplate|leggings|boots)$/);
	if (match) return `textures/items/${materials[match[1]]}_${match[2]}`;
	match = name.match(/^(wooden|stone|iron|golden|diamond|netherite|copper)_(sword|pickaxe|axe|shovel|hoe|spear)$/);
	if (match) return match[2] === "spear" ? `textures/items/spear/${toolMaterials[match[1]]}_spear` : `textures/items/${toolMaterials[match[1]]}_${match[2]}`;
	if (blockIcons[name]) return blockIcons[name];
	let block = false;
	try {
		BlockPermutation.resolve(id);
		block = true;
	} catch (e) {}
	return block ? `textures/blocks/${name}` : `textures/items/${name}`;
}
