use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::env;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};

#[derive(Deserialize)]
struct Passage {
    id: i64,
    text: String,
    heading: Option<String>,
}

#[derive(Deserialize)]
struct ScoreRequest {
    query: String,
    passages: Vec<Passage>,
}

#[derive(Serialize)]
struct ScoredPassage {
    id: i64,
    score: f64,
}

fn tokenize(s: &str) -> HashSet<String> {
    s.to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| w.len() >= 2)
        .map(|w| w.to_string())
        .collect()
}

fn score_passages(req: ScoreRequest) -> Vec<ScoredPassage> {
    let q_tokens = tokenize(&req.query);
    if q_tokens.is_empty() {
        return vec![];
    }
    let mut out: Vec<ScoredPassage> = req
        .passages
        .into_iter()
        .map(|p| {
            let mut combined = p.text;
            if let Some(h) = p.heading {
                combined.push(' ');
                combined.push_str(&h);
            }
            let p_tokens = tokenize(&combined);
            let overlap = q_tokens.intersection(&p_tokens).count() as f64;
            let score = overlap / (q_tokens.len() as f64);
            ScoredPassage { id: p.id, score }
        })
        .filter(|s| s.score > 0.0)
        .collect();
    out.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap_or(std::cmp::Ordering::Equal));
    out
}

fn write_json(mut stream: TcpStream, status: &str, body: &str) {
    let resp = format!(
        "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(resp.as_bytes());
}

fn handle(mut stream: TcpStream) {
    let mut buf = [0u8; 65536];
    let n = match stream.read(&mut buf) {
        Ok(n) if n > 0 => n,
        _ => return,
    };
    let raw = String::from_utf8_lossy(&buf[..n]);
    let first_line = raw.lines().next().unwrap_or("");
    if first_line.starts_with("GET /health") {
        write_json(stream, "200 OK", r#"{"status":"healthy","service":"multivoice-search-rust"}"#);
        return;
    }
    if first_line.starts_with("POST /score") {
        let body = raw.split("\r\n\r\n").nth(1).unwrap_or("");
        match serde_json::from_str::<ScoreRequest>(body) {
            Ok(req) => {
                let scored = score_passages(req);
                let json = serde_json::to_string(&scored).unwrap_or_else(|_| "[]".to_string());
                write_json(stream, "200 OK", &json);
            }
            Err(_) => write_json(stream, "400 Bad Request", r#"{"error":"Invalid JSON"}"#),
        }
        return;
    }
    write_json(stream, "404 Not Found", r#"{"error":"Not found"}"#);
}

fn main() {
    let port = env::var("PORT").unwrap_or_else(|_| "8090".to_string());
    let addr = format!("0.0.0.0:{port}");
    let listener = TcpListener::bind(&addr).expect("bind failed");
    println!("MultiVoice Rust Search Core listening on {addr}");
    for stream in listener.incoming().flatten() {
        std::thread::spawn(|| handle(stream));
    }
}
