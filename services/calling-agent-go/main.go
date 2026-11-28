package main

import (
	"bytes"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"os"
	"strings"
	"time"
)

// MultiVoice Go Telephony & Webhook Gateway:
// High-concurrency HTTP router for Twilio/Vapi/Dograh webhooks with timeout protection
// and automatic fallback between the Python AI Engine and the Next.js portal.

type routeRequest struct {
	Text string `json:"text"`
}

func envOr(k, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(k)); v != "" {
		return strings.TrimRight(v, "/")
	}
	return fallback
}

func main() {
	port := envOr("PORT", "8080")
	aiEngineURL := envOr("AI_ENGINE_URL", "http://localhost:8000")
	appURL := envOr("APP_URL", "https://multi-voice.vercel.app")
	client := &http.Client{Timeout: 8 * time.Second}

	mux := http.NewServeMux()

	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"status":        "healthy",
			"service":       "multivoice-gateway-go",
			"ai_engine_url": aiEngineURL,
			"app_url":       appURL,
		})
	})

	// Route caller text to the trained Python Intent Classifier
	mux.HandleFunc("/route", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req routeRequest
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON", http.StatusBadRequest)
			return
		}
		payload, _ := json.Marshal(req)
		resp, err := client.Post(aiEngineURL+"/classify", "application/json", bytes.NewReader(payload))
		if err != nil {
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{"industry": "GENERAL", "confidence": 0.0, "fallback": true})
			return
		}
		defer resp.Body.Close()
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(resp.StatusCode)
		_, _ = io.Copy(w, resp.Body)
	})

	// High-concurrency webhook forwarder with 8s timeout
	mux.HandleFunc("/webhook/vapi", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		body, err := io.ReadAll(io.LimitReader(r.Body, 2<<20))
		if err != nil {
			http.Error(w, "Bad body", http.StatusBadRequest)
			return
		}
		fwd, err := http.NewRequest(http.MethodPost, appURL+"/api/vapi/webhook", bytes.NewReader(body))
		if err != nil {
			http.Error(w, "Forward error", http.StatusBadGateway)
			return
		}
		fwd.Header.Set("Content-Type", "application/json")
		if auth := r.Header.Get("Authorization"); auth != "" {
			fwd.Header.Set("Authorization", auth)
		}
		resp, err := client.Do(fwd)
		if err != nil {
			http.Error(w, "Upstream unavailable", http.StatusBadGateway)
			return
		}
		defer resp.Body.Close()
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(resp.StatusCode)
		_, _ = io.Copy(w, resp.Body)
	})

	log.Printf("MultiVoice Go Gateway listening on :%s", port)
	if err := http.ListenAndServe(":"+port, mux); err != nil {
		log.Fatal(err)
	}
}
