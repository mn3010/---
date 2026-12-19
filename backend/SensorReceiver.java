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
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Receives confirmed counts from M5Stack. Trusted local network only. */
public class SensorReceiver {
    private static final int DEFAULT_PORT = 8000;
    private static final int MAX_BODY_BYTES = 4096;
    private static final Set<String> BOTH_DEVICES = Set.of("m5-01", "m5-02");
    private static final String DEFAULT_SOLO_DEVICE = "m5-02";
    // Firmware emits canonical JSON in this field order.
    private static final Pattern REPORT = Pattern.compile(
        "\\s*\\{\\s*\"device_id\"\\s*:\\s*\"(m5-0[12])\"\\s*,\\s*\"contact_count\"\\s*:\\s*(0|[1-9][0-9]*)\\s*,\\s*\"session_id\"\\s*:\\s*\"([a-f0-9-]{36})\"\\s*\\}\\s*");

    public static void main(String[] args) throws IOException {
        // Exhibition: both devices required. Single-device test: pass m5-01.
        Set<String> expected = new LinkedHashSet<>(Arrays.asList(
            args.length == 0 ? new String[]{"m5-01", "m5-02"} : args));
        if (expected.isEmpty() || !BOTH_DEVICES.containsAll(expected)) {
            throw new IllegalArgumentException("Usage: java SensorReceiver [m5-01] [m5-02]");
        }
        SensorState state = new SensorState(expected);
        System.out.println("Current session: " + state.session());
        String bindAddress = System.getProperty("nekocan.bindAddress", "0.0.0.0");
        int port = Integer.getInteger("nekocan.port", DEFAULT_PORT);
        HttpServer server = HttpServer.create(new InetSocketAddress(bindAddress, port), 0);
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
            if (!match.matches()) {
                send(exchange, 400, "device_id, contact_count and session_id required", "text/plain"); return;
            }
            String id = match.group(1), rawCount = match.group(2), session = match.group(3);
            long count;
            try { count = Long.parseLong(rawCount); }
            catch (NumberFormatException ex) {
                send(exchange, 400, "Invalid contact_count", "text/plain"); return;
            }
            if (count > 4294967295L) {
                send(exchange, 400, "Invalid contact_count", "text/plain"); return;
            }
            int status = state.update(id, count, session);
            if (status == 400) {
                send(exchange, 400, "Unexpected device", "text/plain"); return;
            }
            if (status == 409) {
                send(exchange, 409, "Stale session or conflicting report", "text/plain"); return;
            }
            System.out.printf("Received %s count=%d%n", id, count);
            send(exchange, 200, "OK", "text/plain");
        });
        server.createContext("/api/session", exchange -> {
            if (!"GET".equals(exchange.getRequestMethod())) {
                send(exchange, 405, "Method Not Allowed", "text/plain"); return;
            }
            send(exchange, 200, state.session(), "text/plain");
        });
        server.createContext("/api/status", exchange -> {
            if (!"GET".equals(exchange.getRequestMethod())) {
                send(exchange, 405, "Method Not Allowed", "text/plain"); return;
            }
            send(exchange, 200, state.json(), "application/json");
        });
        server.createContext("/api/start", exchange -> {
            if (!"POST".equals(exchange.getRequestMethod())) {
                send(exchange, 405, "Method Not Allowed", "text/plain"); return;
            }
            String query = exchange.getRequestURI().getQuery();
            if (!"players=1".equals(query) && !"players=2".equals(query)) {
                send(exchange, 400, "players must be 1 or 2", "text/plain"); return;
            }
            send(exchange, 200, state.start("players=1".equals(query)), "application/json");
        });
        server.createContext("/api/reset", exchange -> {
            if (!"POST".equals(exchange.getRequestMethod())) {
                send(exchange, 405, "Method Not Allowed", "text/plain"); return;
            }
            send(exchange, 200, state.reset(), "application/json");
        });
        server.setExecutor(java.util.concurrent.Executors.newCachedThreadPool());
        server.start();
        System.out.println("Listening on port " + server.getAddress().getPort()
            + " (/contact, /api/status, /api/start, /api/reset)");
        System.out.println("Expected devices: " + expected);
        Runtime.getRuntime().addShutdownHook(new Thread(() -> server.stop(0)));
    }

    private static class SensorState {
        private final Set<String> soloDevice;
        private Set<String> expected;
        private final Map<String, Long> reports = new LinkedHashMap<>();
        private String session = UUID.randomUUID().toString();
        synchronized String session() { return session; }
        SensorState(Set<String> expected) {
            this.expected = expected;
            soloDevice = expected.size() == 1 ? expected : Set.of(DEFAULT_SOLO_DEVICE);
        }
        synchronized int update(String id, long count, String reportSession) {
            if (!session.equals(reportSession)) {
                System.out.printf("Rejected %s count=%d reason=session_mismatch current_session=%s received_session=%s%n",
                    id, count, session, reportSession);
                return 409;
            }
            if (!expected.contains(id)) return 400;
            Long previous = reports.get(id);
            if (previous != null) {
                if (previous.longValue() != count) {
                    System.out.printf("Rejected %s count=%d reason=count_conflict previous_count=%d session=%s%n",
                        id, count, previous, session);
                    return 409;
                }
                return 200;
            }
            reports.put(id, count);
            return 200;
        }
        synchronized String start(boolean solo) {
            expected = solo ? soloDevice : BOTH_DEVICES;
            System.out.println("Expected devices: " + expected);
            return reset();
        }
        synchronized String reset() {
            reports.clear();
            session = UUID.randomUUID().toString();
            System.out.println("Current session: " + session);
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
