import { Router } from "express";
import { v4 as uuidv4 } from "uuid";
import { randomBytes } from "crypto";
import { saveDcrClient } from "./store.js";

/**
 * RFC 7591: Dynamic Client Registration.
 * Claude registers itself as an OAuth client before starting the auth flow.
 */
export function createRegisterRouter(): Router {
  const router = Router();

  router.post("/register", async (req, res) => {
    const {
      client_name,
      redirect_uris,
      grant_types,
      response_types,
      token_endpoint_auth_method,
    } = req.body;

    if (!client_name || !redirect_uris || !Array.isArray(redirect_uris)) {
      res.status(400).json({
        error: "invalid_client_metadata",
        error_description:
          "client_name and redirect_uris (array) are required",
      });
      return;
    }

    const clientId = uuidv4();
    const clientSecret = randomBytes(32).toString("hex");

    const client = {
      clientId,
      clientSecret,
      clientName: client_name,
      redirectUris: redirect_uris,
      grantTypes: grant_types ?? ["authorization_code", "refresh_token"],
      responseTypes: response_types ?? ["code"],
      createdAt: Date.now(),
    };

    await saveDcrClient(client);

    res.status(201).json({
      client_id: clientId,
      client_secret: clientSecret,
      client_name: client.clientName,
      redirect_uris: client.redirectUris,
      grant_types: client.grantTypes,
      response_types: client.responseTypes,
      token_endpoint_auth_method: token_endpoint_auth_method ?? "client_secret_post",
    });
  });

  return router;
}
