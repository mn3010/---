import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Receives confirmed counts from M5Stack. Trusted local network only. */
public class SensorReceiver {
    private static final int PORT = 8000;
    private static final int MAX_BODY_BYTES = 4096;
    // The firmware sends exactly this object, in either field order.
    private static final Pattern REPORT = Pattern.compile(
        "\\s*\\{\\s*\"device_id\"\\s*:\\s*\"(m5-0[12])\"\\s*,\\s*\"contact_count\"\\s*:\\s*(0|[1-9][0-9]*)\\s*\\}\\s*");
    private static final Pattern REVERSED_REPORT = Pattern.compile(
        "\\s*\\{\\s*\"contact_count\"\\s*:\\s*(0|[1-9][0-9]*)\\s*,\\s*\"device_id\"\\s*:\\s*\"(m5-0[12])\"\\s*\\}\\s*");

    public static void main(String[] args) throws IOException {
        // Exhibition: both devices required. Single-device test: pass m5-01.
        Set<String> expected = new LinkedHashSet<>(Arrays.asList(
            args.length == 0 ? new String[]{"m5-01", "m5-02"} : args));
        if (expected.isEmpty() || !Set.of("m5-01", "m5-02").containsAll(expected)) {
            throw new IllegalArgumentException("Usage: java SensorReceiver [m5-01] [m5-02]");
        }
        SensorState state = new SensorState(expected);
        HttpServer server = HttpServer.create(new InetSocketAddress("0.0.0.0", PORT), 0);
        server.createContext("/contact", exchange -> {
            if (!"POST".equals(exchange.getRequestMethod())) {
                send(exchange, 405, "Method Not Allowed", "text/plain"); return;
            }
            byte[] bytes;
            try (InputStream in = exchange.getRequestBody()) {
                bytes = in.readNBytes(MAX_BODY_BYTES + 1);
            }
            if (bytes.length == 0 || bytes.length > MAX_BODY_BYTES) {
                send(exchange, 400, "Invalid request size", "text/plain"); return;
            }
            String body = new String(bytes, StandardCharsets.UTF_8);
            Matcher match = REPORT.matcher(body);
            String id, rawCount;
            if (match.matches()) {
                id = match.group(1); rawCount = match.group(2);
            } else {
                match = REVERSED_REPORT.matcher(body);
                if (!match.matches()) {
                    send(exchange, 400, "device_id and contact_count required", "text/plain"); return;
                }
                id = match.group(2); rawCount = match.group(1);
            }
            long count;
            try { count = Long.parseLong(rawCount); }
            catch (NumberFormatException ex) {
                send(exchange, 400, "Invalid contact_count", "text/plain"); return;
            }
            if (count > 4294967295L || !expected.contains(id)) {
                send(exchange, 400, "Unexpected device or contact_count out of range", "text/plain"); return;
            }
            state.update(id, count);
            System.out.printf("Received %s count=%d%n", id, count);
            send(exchange, 200, "OK", "text/plain");
        });
        server.createContext("/api/status", exchange -> {
            if (!"GET".equals(exchange.getRequestMethod())) {
                send(exchange, 405, "Method Not Allowed", "text/plain"); return;
            }
            send(exchange, 200, state.json(), "application/json");
        });
        server.createContext("/api/reset", exchange -> {
            if (!"POST".equals(exchange.getRequestMethod())) {
                send(exchange, 405, "Method Not Allowed", "text/plain"); return;
            }
            send(exchange, 200, state.reset(), "application/json");
        });
        server.setExecutor(java.util.concurrent.Executors.newCachedThreadPool());
        server.start();
        System.out.println("Listening on port " + PORT + " (/contact, /api/status, /api/reset)");
        System.out.println("Expected devices: " + expected);
        Runtime.getRuntime().addShutdownHook(new Thread(() -> server.stop(0)));
    }

    private static class SensorState {
        private final Set<String> expected;
        private final Map<String, Long> reports = new LinkedHashMap<>();
        SensorState(Set<String> expected) { this.expected = expected; }
        synchronized void update(String id, long count) {
            // A retransmission replaces that device's report; it never adds twice.
            reports.put(id, count);
        }
        synchronized String reset() {
            reports.clear();
            return json();
        }
        synchronized String json() {
            long total = reports.values().stream().mapToLong(Long::longValue).sum();
            boolean ready = reports.keySet().containsAll(expected);
            // Keep the existing React API shape. connected means all final reports
            // received since reset, NOT live Wi-Fi connectivity or a heartbeat.
            return "{\"contact\":false,\"button_b\":false,\"count\":" + total
                + ",\"recording\":true,\"connected\":" + ready
                + ",\"uptime_ms\":0,\"received_devices\":" + reports.size()
                + ",\"expected_devices\":" + expected.size() + "}";
        }
    }

    private static void send(HttpExchange exchange, int status, String body, String contentType)
        throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", contentType + "; charset=utf-8");
        exchange.getResponseHeaders().set("Cache-Control", "no-store");
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream out = exchange.getResponseBody()) { out.write(bytes); }
    }
}
