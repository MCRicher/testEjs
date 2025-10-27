async function getPlayerCode() {
    const scripts = document.querySelectorAll('script[src]');
    const playerRegex = /.*\/s\/player\/([^\/]*)\/.*.js$/;
    
    for (const script of scripts) {
        if (playerRegex.test(script.src)) {
            const response = await fetch(script.src);
            if (!response.ok) {
                continue;
            }
            const playerCode = await response.text();
            const match = script.src.match(playerRegex);
            const playerId = match[1];
            return {
                playerId: playerId,
                playerCode: playerCode,
                scriptUrl: script.src
            };
        }
    }
    
    throw new Error('could not find player code');
}

ytHook.solver({ 
    type: "player", 
    player: playerCode.playerCode, 
    output_preprocessed: false, 
    requests: [
        { type: "n", challenges: ["ZdZIqFPQK-Ty8wId"] },
        { type: "sig", challenges: ["gN7a-hudCuAuPH6fByOk1_GNXN0yNMHShjZXS2VOgsEItAJz0tipeavEOmNdYN-wUtcEqD3bCXjc0iyKfAyZxCBGgIARwsSdQfJ2CJtt"] }
    ] 
})
