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
    
    throw new Error('未找到有效的播放器代码');
}