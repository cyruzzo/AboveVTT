/** AboveApi - functions that call the abovevtt api endpoints */

class AboveApiConfig {

  constructor(baseUrl) {
    this.#baseUrl = baseUrl
  }

  /** @return {string} */
  get baseUrl() { return this.#baseUrl; }
  #baseUrl;

  static get dev() {
    return new AboveApiConfig("https://jiv5p31gj3.execute-api.eu-west-1.amazonaws.com");
  }
  static get prod() {
    return new AboveApiConfig("https://services.abovevtt.net");
  }
}

class AboveApi {

  static #buildUrl(action, extraParams, campaignSecret) {
    const secret = campaignSecret || window.CAMPAIGN_SECRET;
    const url = `${this.config.baseUrl}/services?action=${action}&campaign=${secret}`;
    const extraParamString = $.param(extraParams);
    if (extraParamString) {
      return `${url}&${extraParamString}`;
    }
    return url;
  }

  static get config() {
    if (new URLSearchParams(window.location.search).has("dev")) {
      return AboveApiConfig.dev;
    } else if (typeof AVTT_ENVIRONMENT?.baseUrl === "string" && AVTT_ENVIRONMENT.baseUrl.length > 1) {
      return new AboveApiConfig(AVTT_ENVIRONMENT.baseUrl);
    } else {
      return AboveApiConfig.prod;
    }
  };

  static async fetchJson(action, extraParams, campaignSecret) {
    const url = this.#buildUrl(action, extraParams, campaignSecret);
    let request;
    try {
      request = await fetch(url);
    } catch (error) {
      if (action === "getSceneList") {
        throw new Error(`AboveApi network error for '${action}'`);
      }
      const wrappedError = new Error(`AboveApi network error for '${action}': ${error.message}`);
      throw wrappedError;
    }
    let sceneListResponseDetails;
    if (action === "getSceneList") {
      const mediaType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
      // A server-controlled header can contain private data even before its parameters.
      const safeMediaType = [
        "application/json",
        "application/problem+json",
        "application/octet-stream",
        "application/xhtml+xml",
        "application/xml",
        "text/html",
        "text/plain",
        "text/xml"
      ].find(type => type === mediaType) ?? (mediaType ? "unrecognized" : "missing");
      sceneListResponseDetails = `HTTP ${request.status}, Content-Type: ${safeMediaType}`;
    }
    if (!request.ok) {
      if (sceneListResponseDetails) {
        throw new Error(`AboveApi request failed for '${action}' (${sceneListResponseDetails})`);
      }
      const errorText = await request.text().catch(() => 'Unknown error');
      const httpError = new Error(`AboveApi HTTP ${request.status} for '${action}': ${errorText}`);
      throw httpError;
    }
    let response;
    try {
      response = await request.json();
    } catch (error) {
      if (sceneListResponseDetails) {
        // JSON parser messages can contain excerpts of the response body.
        let reason = "response body could not be read";
        if (error instanceof SyntaxError) {
          reason = error.message.startsWith("Unexpected end of JSON input")
            ? "SyntaxError: unexpected end of JSON input"
            : "SyntaxError: malformed JSON";
        } else if (error instanceof TypeError) {
          reason = "TypeError: response body could not be read";
        } else if (error.name === "AbortError") {
          reason = "AbortError: response body read was aborted";
        }
        throw new Error(`AboveApi: invalid JSON response for '${action}' (${sceneListResponseDetails}, ${reason})`);
      }
      const parseError = new Error(`AboveApi: invalid JSON response for '${action}'`);
      throw parseError;
    }
    const safeErrorMessage = sceneListResponseDetails
      ? `AboveApi service error for 'getSceneList' (${sceneListResponseDetails})`
      : undefined;
    this.checkForErrors(response, safeErrorMessage);
    return response;
  }

  static checkForErrors(response, safeErrorMessage) {
    if (typeof response.message === "string" && response.message.toLowerCase().includes("error")) {
      throw new Error(safeErrorMessage ?? response.message);
    }
  }

  static async getSceneList() {
    if (!window.DM) return;
    const response = await this.fetchJson("getSceneList");
    if (response.Items && Array.isArray(response.Items)) {
      console.log("AboveApi.getSceneList");
      response.Items = await normalize_scene_urls(response.Items);
      return response.Items.map(item => item.data);
    } else {
      console.log("AboveApi.getSceneList returned an empty list");
      return [];
    }
  }

  static async getCurrentScene(forceFullResponse=false) {
    const response = await this.fetchJson("getCurrentScene");
    console.log("AboveApi.getCurrentScene", response);
    if(!window.DM && response.playerscene.players && !forceFullResponse){
      if(response.playerscene[window.PLAYER_ID])
        response.playerscene = response.playerscene[window.PLAYER_ID];
      else
        response.playerscene = response.playerscene.players;
    }
    window.splitPlayerScenes = response.playerscene
    return response;
  }


  static async getCampaignData() {
    const response = await this.fetchJson("getCampaignData");
    console.log("AboveApi.getCampaignData", response);
    if(response.Item && response.Item.data) {
      return response.Item.data
    }
    return {};
  }

  static async setCampaignData(bodyExtras = {}) {
    const config = {
      method: 'PUT',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ cloud: 1, ...bodyExtras })
    }
    const url = this.#buildUrl("setCampaignData")
    let request;
    try {
      request = await fetch(url, config);
    } catch (error) {
      const wrappedError = new Error(`AboveApi network error for 'setCampaignData': ${error.message}`);
      throw wrappedError;
    }
    if (!request.ok) {
      const errorText = await request.text().catch(() => 'Unknown error');
      const httpError = new Error(`AboveApi HTTP ${request.status} for 'setCampaignData': ${errorText}`);
      throw httpError;
    }
    let response;
    try {
      response = await request.json();
    } catch (error) {
      const parseError = new Error("AboveApi: invalid JSON response for 'setCampaignData'");
      throw parseError;
    }
    console.log("AboveApi.setCampaignData", response);
    return response;
  }

  static async getScene(sceneId) {
    const response = await this.fetchJson("getScene", {scene: sceneId});
    noisy_log(`AboveApi.getScene(${sceneId})`, response);
    return response;
  }

  static async exportScenes(campaignSecret) {
    const response = await this.fetchJson("export_scenes", undefined, campaignSecret);
    noisy_log(`AboveApi.exportScenes`, response);
    return response;
  }

  static async migrateScenes(gameId, scenes) {
    console.debug(`AboveApi.migrateScenes gameId: ${gameId}`, scenes);
    if (!Array.isArray(scenes)) {
      throw new Error(`AboveApi.migrateScenes received the wrong data type: ${typeof scenes}`);
    }
    if (scenes.length === 0) {
      throw new Error(`AboveApi.migrateScenes received an empty list of scenes`);
    }
    for(let i = 0; i<scenes.length; i++){
      if(scenes[i].tokens !== null && typeof scenes[i].tokens === 'object'){
        let tokensObject = {}
        for(let token of Object.values(scenes[i].tokens)){
          tokensObject[token.id] = token;   
        } 
        scenes[i].tokens = tokensObject;
      }
    }
    // never upload data urls
    const sanitizedScenes = await normalize_scene_urls(scenes);
    console.log(`AboveApi.migrateScenes about to upload`, sanitizedScenes);
    if(JSON.stringify(sanitizedScenes).length > 4000000 && sanitizedScenes.length>1) {
      let newScenes1 = sanitizedScenes.slice(0, parseInt(sanitizedScenes.length/2))
      let newScenes2 = sanitizedScenes.slice(parseInt(sanitizedScenes.length/2), sanitizedScenes.length)
      await AboveApi.migrateScenes(window.gameId, newScenes1);
      await AboveApi.migrateScenes(window.gameId, newScenes2);
    }
    else{
      const url = this.#buildUrl("migrate");
      const config = {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(sanitizedScenes)
      }

      let request;
      try {
        request = await fetch(url, config);
      } catch (error) {
        const wrappedError = new Error(`AboveApi network error for 'migrateScenes': ${error.message}`);
        throw wrappedError
      }
      if (!request.ok) {
        const errorText = await request.text().catch(() => 'Unknown error');
        const httpError = new Error(`AboveApi HTTP ${request.status} for 'migrateScenes': ${errorText}`);
        throw httpError;
      }
      console.log("AboveApi.migrateScenes request", request);
      const response = await request.text();
      console.log("AboveApi.migrateScenes response", response);
      try {
        localStorage.setItem(`Migrated${gameId}`, "1");
      } catch (error) {
        console.warn("AboveApi.migrateScenes: failed to save migration flag to localStorage", error);
      }
    }
    
    return sanitizedScenes;
  }

}
