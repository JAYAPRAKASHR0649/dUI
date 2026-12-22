// UpdateClinicalContext — JavaScript node
// Input parameters (all Text): Application, Screen, ScreenTitle, ActiveTab,
// ContextScope, DataKey, DataJSON (= JSONSerialize(...)), HealthId

var application  = ($parameters.Application  || "").toString().trim();
var screen       = ($parameters.Screen       || "").toString().trim();
var screenTitle  = ($parameters.ScreenTitle  || "").toString().trim();
var activeTab    = ($parameters.ActiveTab    || "").toString().trim();
var contextScope = ($parameters.ContextScope || "").toString().trim();
var dataKey      = ($parameters.DataKey      || "").toString().trim();
var healthId     = ($parameters.HealthId     || "").toString().trim();

if (!application || !screen || !dataKey) {
    console.warn("[Luvelo] Context not sent: Application, Screen and DataKey are required.");
    return;
}

var incomingData = null;
try {
    incomingData = $parameters.DataJSON ? JSON.parse($parameters.DataJSON) : null;
} catch (e) {
    console.warn("[Luvelo] Context not sent: DataJSON is not valid JSON.", e);
    return;
}

// Keep data from earlier fetches on the same screen and patient (e.g. patient + visit).
var previous = window.LuveloClinicalContext;
var sameContext = previous &&
    previous.application === application &&
    previous.screen === screen &&
    (previous.contextScope || "") === contextScope &&
    (previous.patientHealthId || "") === healthId;

var data = {};
if (sameContext && previous.data) {
    for (var k in previous.data) data[k] = previous.data[k];
}
data[dataKey] = incomingData;

var context = {
    contextVersion: 1,
    source: "OutSystems",
    application: application,
    screen: screen,
    screenTitle: screenTitle,
    activeTab: activeTab,
    contextScope: contextScope,
    patientHealthId: healthId,
    data: data
};

// Always set the page value first: the bot reads it when each message is sent,
// so this works even if the bot has not loaded yet.
window.LuveloClinicalContext = context;

var embed = window.CopilotKitEmbed;
if (embed && typeof embed.setContext === "function") {
    embed.setContext(context);
    if (healthId && typeof embed.setHealthId === "function" &&
        (typeof embed.getHealthId !== "function" || embed.getHealthId() !== healthId)) {
        embed.setHealthId(healthId);
    }
} else {
    window.dispatchEvent(new CustomEvent("luvelo:context-updated", { detail: context }));
}
