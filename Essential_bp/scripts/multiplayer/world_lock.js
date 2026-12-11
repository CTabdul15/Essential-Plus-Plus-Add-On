import { system, WeatherType, world } from "@minecraft/server";
import { Module, moduleManager } from "../mainCore.js";

const times = [undefined, 23000, 1000, 6000, 12000, 13000, 18000, "current"];
const weathers = [undefined, WeatherType.Clear, WeatherType.Rain, WeatherType.Thunder];
const lockedTimeKey = "es:lockedTime";
const ownsDaylightKey = "es:lockOwnsDaylight";
const ownsWeatherKey = "es:lockOwnsWeather";
const checkEvery = 100;
const weatherDuration = 1000000;

class WorldLockModule extends Module {
	constructor() {
		super(
			"Weather & Time Lock",
			"Keeps the time of day and the weather the way you want them.",
			"Pick a time (sunrise, day, noon, sunset, night, midnight or the current time) and a weather (clear, rain or thunder). The day cycle or weather cycle stops and the world stays like that, also after sleeping or /time set. Turn a lock off to let time and weather run normally again.",
			false,
			"textures/items/clock_item",
		);
		this.settings = {
			timeLock: { type: "dropdown", label: "Lock Time", tooltip: "The time of day the world stays at. Current Time freezes the time it is right now.", options: ["Off", "Sunrise", "Day", "Noon", "Sunset", "Night", "Midnight", "Current Time"] },
			weatherLock: { type: "dropdown", label: "Lock Weather", tooltip: "The weather the world stays at.", options: ["Off", "Clear", "Rain", "Thunder"] },
		};
		this.isEnabled = false;
		this.timeLock = 0;
		this.weatherLock = 0;

		world.afterEvents.weatherChange.subscribe(({ dimension, newWeather }) => {
			const weather = weathers[this.weatherLock];
			if (!this.isEnabled || !weather || newWeather === weather) return;
			system.run(() => this.applyWeather(world.getDimension(dimension)));
		});
	}

	onLoad() {
		this.apply(true);
	}

	onUnload() {
		this.release(true, true);
		world.setDynamicProperty(lockedTimeKey, undefined);
	}

	tick() {
		if (system.currentTick % checkEvery === 0) this.apply(false);
	}

	targetTime() {
		const time = times[this.timeLock];
		if (time !== "current") return time;
		let stored = world.getDynamicProperty(lockedTimeKey);
		if (typeof stored !== "number") {
			stored = world.getTimeOfDay();
			world.setDynamicProperty(lockedTimeKey, stored);
		}
		return stored;
	}

	apply(force) {
		const time = this.targetTime();
		if (time === undefined) {
			this.release(true, false);
			world.setDynamicProperty(lockedTimeKey, undefined);
		} else {
			if (world.gameRules.doDayLightCycle !== false) world.gameRules.doDayLightCycle = false;
			world.setDynamicProperty(ownsDaylightKey, true);
			if (Math.abs(world.getTimeOfDay() - time) > 20) world.setTimeOfDay(time);
		}
		if (!weathers[this.weatherLock]) this.release(false, true);
		else {
			if (world.gameRules.doWeatherCycle !== false) world.gameRules.doWeatherCycle = false;
			world.setDynamicProperty(ownsWeatherKey, true);
			if (force) this.applyWeather(world.getDimension("overworld"));
		}
	}

	applyWeather(dimension) {
		const weather = weathers[this.weatherLock];
		if (!weather) return;
		try {
			dimension.setWeather(weather, weatherDuration);
		} catch (e) {}
	}

	release(daylight, weather) {
		if (daylight && world.getDynamicProperty(ownsDaylightKey) === true) {
			world.gameRules.doDayLightCycle = true;
			world.setDynamicProperty(ownsDaylightKey, undefined);
		}
		if (weather && world.getDynamicProperty(ownsWeatherKey) === true) {
			world.gameRules.doWeatherCycle = true;
			world.setDynamicProperty(ownsWeatherKey, undefined);
		}
	}
}

moduleManager.registerModule(new WorldLockModule());
