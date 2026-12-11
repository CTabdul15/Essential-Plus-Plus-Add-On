import { EquipmentSlot, system, world } from "@minecraft/server";
import { Module, moduleManager } from "../mainCore.js";

const historyTime = 10000;
const causeNames = {
	anvil: "a falling anvil",
	blockExplosion: "an explosion",
	campfire: "a campfire",
	contact: "a cactus or berry bush",
	drowning: "drowning",
	entityAttack: "an attack",
	entityExplosion: "an explosion",
	fall: "fall damage",
	fallingBlock: "a falling block",
	fire: "fire",
	fireTick: "burning",
	fireworks: "fireworks",
	flyIntoWall: "flying into a wall",
	freezing: "freezing",
	lava: "lava",
	lightning: "lightning",
	magic: "magic",
	magma: "a magma block",
	projectile: "a projectile",
	sonicBoom: "a sonic boom",
	stalactite: "a stalactite",
	stalagmite: "a stalagmite",
	starve: "starvation",
	suffocation: "suffocation",
	thorns: "thorns",
	void: "the void",
	wither: "the wither effect",
};

function causeName(cause) {
	return causeNames[cause] ?? String(cause).replace(/([A-Z])/g, " $1").toLowerCase();
}

function prettyId(typeId) {
	return typeId
		.slice(typeId.indexOf(":") + 1)
		.split("_")
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join(" ");
}

function entityName(entity) {
	if (!entity?.isValid) return undefined;
	if (entity.typeId === "minecraft:player") return entity.name;
	return entity.nameTag ? `${entity.nameTag.replace(/§./g, "")} (${prettyId(entity.typeId)})` : prettyId(entity.typeId);
}

function weaponName(entity) {
	try {
		const item = entity?.getComponent("equippable")?.getEquipment(EquipmentSlot.Mainhand);
		if (!item) return undefined;
		return item.nameTag ? item.nameTag.replace(/§./g, "") : prettyId(item.typeId);
	} catch (e) {
		return undefined;
	}
}

const hearts = (damage) => `${(Math.round(damage) / 2).toFixed(1).replace(/\.0$/, "")}`;

class DeathRecapModule extends Module {
	constructor() {
		super(
			"Death Recap",
			"Tells you what killed you and how much damage you took.",
			"When you die, a chat message shows what killed you, the weapon and distance of the killer, and the damage you took in the last 10 seconds before dying.",
			false,
			"textures/ui/heart_background",
		);
		this.settings = {
			showBreakdown: {
				type: "toggle",
				label: "Show Damage Breakdown",
				tooltip: "Also lists the damage you took in the last 10 seconds, grouped by source.",
			},
		};
		this.isEnabled = true;
		this.showBreakdown = true;
		this.history = new Map();

		world.afterEvents.entityHurt.subscribe(
			({ hurtEntity, damage, damageSource }) => {
				if (!this.isEnabled || damage <= 0) return;
				const now = Date.now();
				const list = (this.history.get(hurtEntity.id) ?? []).filter((hit) => now - hit.time < historyTime);
				list.push({ time: now, damage, cause: damageSource.cause, source: entityName(damageSource.damagingEntity) });
				this.history.set(hurtEntity.id, list);
			},
			{ entityTypes: ["minecraft:player"] },
		);
		world.afterEvents.entityDie.subscribe(
			({ deadEntity, damageSource }) => {
				if (!this.isEnabled) return;
				try {
					this.recap(deadEntity, damageSource);
				} catch (e) {
					console.warn(`[Death Recap] ${e}`);
				}
				this.history.delete(deadEntity.id);
			},
			{ entityTypes: ["minecraft:player"] },
		);
		world.afterEvents.playerLeave.subscribe(({ playerId }) => this.history.delete(playerId));
	}

	recap(player, damageSource) {
		const now = Date.now();
		const hits = (this.history.get(player.id) ?? []).filter((hit) => now - hit.time < historyTime);
		const killer = damageSource.damagingEntity?.isValid ? damageSource.damagingEntity : undefined;
		const shooter = damageSource.damagingProjectile?.isValid ? damageSource.damagingProjectile : undefined;
		const lines = ["§c§lYou died§r"];
		if (killer && killer.id !== player.id) {
			const distance = Math.hypot(killer.location.x - player.location.x, killer.location.y - player.location.y, killer.location.z - player.location.z);
			const weapon = shooter ? prettyId(shooter.typeId) : weaponName(killer);
			let line = `§7Killed by §f${entityName(killer)}`;
			if (weapon) line += ` §7using §f${weapon}`;
			line += ` §7from §f${distance.toFixed(1)} §7blocks away`;
			lines.push(line);
			try {
				const health = killer.getComponent("health");
				if (health) lines.push(`§7They had §c${hearts(health.currentValue)} ❤ §7left`);
			} catch (e) { }
		} else {
			lines.push(`§7Cause: §f${causeName(damageSource.cause)}`);
		}
		if (this.showBreakdown && hits.length) {
			const groups = new Map();
			for (const hit of hits) {
				const key = hit.source ?? causeName(hit.cause);
				const group = groups.get(key) ?? { damage: 0, hits: 0 };
				group.damage += hit.damage;
				group.hits++;
				groups.set(key, group);
			}
			const total = hits.reduce((sum, hit) => sum + hit.damage, 0);
			lines.push(`§7Damage in the last 10s: §c${hearts(total)} ❤`);
			for (const [name, group] of [...groups].sort((a, b) => b[1].damage - a[1].damage).slice(0, 4)) {
				lines.push(`§8 - §f${name}§7: §c${hearts(group.damage)} ❤ §8(${group.hits} ${group.hits === 1 ? "hit" : "hits"})`);
			}
		}
		const { x, y, z } = player.location;
		lines.push(`§7Died at §f${Math.floor(x)} ${Math.floor(y)} ${Math.floor(z)} §7in §f${prettyId(player.dimension.id)}`);
		system.run(() => {
			if (player.isValid) player.sendMessage(lines.join("\n"));
		});
	}
}

moduleManager.registerModule(new DeathRecapModule());
