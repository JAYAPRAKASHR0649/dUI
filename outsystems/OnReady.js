(function initializeCopilotKit() {
    const CONTAINER_CLASS = "copilotkit-container";
    const CONTAINER_ID = "copilotkit-root";
    const OBSERVER_PROPERTY = "__copilotKitObserver";

    const activeScreen = document.querySelector(".active-screen") || document;
    const container = activeScreen.querySelector("." + CONTAINER_CLASS);

    if (!container) {
        console.error("[CopilotKit] Container not found.");
        return;
    }

    const embed = window.CopilotKitEmbed;
    if (!embed || typeof embed.mount !== "function") {
        console.error("[CopilotKit] Bundle not loaded.");
        return;
    }

    if (!container.id) {
        container.id = CONTAINER_ID;
    }
    const mountId = container.id;

    container.style.width = "0";
    container.style.height = "0";
    container.style.minHeight = "0";

    const previousObserver = container[OBSERVER_PROPERTY];
    if (previousObserver) {
        previousObserver.disconnect();
    }

    const cleanupObserver = new MutationObserver(function () {
        if (container.isConnected) {
            return;
        }
        cleanupObserver.disconnect();
        if (container[OBSERVER_PROPERTY] === cleanupObserver) {
            delete container[OBSERVER_PROPERTY];
        }
        if (!document.getElementById(mountId)) {
            embed.unmount(mountId);
        }
    });

    container[OBSERVER_PROPERTY] = cleanupObserver;
    cleanupObserver.observe(document.body, { childList: true, subtree: true });

    // JS node inputs: PatientHealthId, UserId, Application, Screen (all optional).
    const param = function (name) {
        return String((typeof $parameters !== "undefined" && $parameters[name]) || "").trim();
    };
    const patientHealthId = param("PatientHealthId");
    const userId = param("UserId");
    const application = param("Application") || "Sandbox_Solverines";
    const screen = param("Screen") || "OpenGuiTest";

    // OnAfterFetch may already have sent this screen's data: never replace it with an empty set.
    const existing = window.LuveloClinicalContext;
    const sameScreen = existing && existing.application === application && existing.screen === screen;
    if (!sameScreen) {
        embed.setContext({
            source: "OutSystems",
            patientHealthId: patientHealthId,
            application: application,
            screen: screen,
            data: {},
        });
    } else if (patientHealthId && existing.patientHealthId !== patientHealthId) {
        embed.setHealthId(patientHealthId);
    }

    requestAnimationFrame(function () {
        if (!container.isConnected) {
            cleanupObserver.disconnect();
            return;
        }

        // The agent, key and address come from the bundle's .env, so they are set in one place only.
        const live = window.LuveloClinicalContext;
        embed.mount(mountId, patientHealthId || (live && live.patientHealthId) || "", {
            mode: "floating",
            transport: "cloud",
            hideHeader: false,
            userId: userId,
        });

        console.log("[CopilotKit] Mounted successfully.");
    });
})();
