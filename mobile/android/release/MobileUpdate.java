// SPDX-License-Identifier: AGPL-3.0-or-later
import com.android.apksig.ApkVerifier;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.Signature;
import java.security.cert.X509Certificate;
import java.util.Arrays;
import java.util.Base64;
import java.util.HexFormat;
import java.util.regex.Pattern;

import static java.nio.charset.StandardCharsets.UTF_8;

/** Local source-file launcher. Never accept a caller-supplied payload or certificate. */
final class MobileUpdate {
    private static final String PACKAGE = "io.github.gilboyjohn.corecut.touch";
    private static final String PIN = "1e897b4cc0ccc567381dee446bc8b9eda2bb4f57dfb89ad2dfba59e022399e03";
    private static final String NUMBER = "(?:0|[1-9][0-9]{0,2})";
    private static final Pattern URL = Pattern.compile(
        "(?iu)//|\\b(?:https?|file|mailto|intent|javascript|data):|\\bwww\\.|\\b[\\p{L}0-9-]+\\.[a-z]{2,}\\b");

    private static void require(boolean ok, String message) {
        if (!ok) throw new IllegalArgumentException(message);
    }

    private static String hex(byte[] bytes) {
        return HexFormat.of().formatHex(bytes);
    }

    private static String sha256(Path file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = Files.newInputStream(file)) {
            byte[] buffer = new byte[256 * 1024];
            for (int n; (n = in.read(buffer)) != -1;) digest.update(buffer, 0, n);
        }
        return hex(digest.digest());
    }

    private static X509Certificate checkApk(Path apk, Path aapt, String version, int code) throws Exception {
        require(version.matches(NUMBER + "\\." + NUMBER + "\\." + NUMBER)
                && code >= 21 && code <= 2_100_000_000, "Invalid Android version");
        require(Files.isRegularFile(apk) && Files.size(apk) > 0 && Files.size(apk) <= 512L * 1024 * 1024,
                "Invalid APK size");
        // Use the verifier bundled in the SDK's apksigner.jar. The certificate is
        // taken from verified APK signatures, never from the update document.
        var result = new ApkVerifier.Builder(apk.toFile()).build().verify();
        require(result.isVerified() && (result.isVerifiedUsingV2Scheme() || result.isVerifiedUsingV3Scheme())
                && result.getSignerCertificates().size() == 1, "Expected a verified, single-signer APK");
        X509Certificate cert = result.getSignerCertificates().get(0);
        require(PIN.equals(hex(MessageDigest.getInstance("SHA-256").digest(cert.getEncoded()))),
                "APK signer differs from the CoreCut Mobile publisher");

        var command = new ProcessBuilder(aapt.toString(), "dump", "badging", apk.toString());
        command.environment().remove("CORECUT_STORE_PASS");
        command.redirectError(ProcessBuilder.Redirect.DISCARD);
        Process process = command.start();
        String first;
        try (var reader = process.inputReader(UTF_8)) {
            first = reader.readLine();
            while (reader.readLine() != null) { /* Drain the rest of aapt's output. */ }
        }
        String expected = "package: name='" + PACKAGE + "' versionCode='" + code + "' versionName='" + version + "'";
        require(process.waitFor() == 0 && first != null && (first.equals(expected) || first.startsWith(expected + " "))
                && !first.contains(" split="), "APK package or version does not match the source manifest");
        return cert;
    }

    private static String escapedNotes(String notes) {
        require(notes.length() <= 800 && !URL.matcher(notes).find() && notes.codePoints().allMatch(c ->
                c == '\n' || (!Character.isISOControl(c) && Character.getType(c) != Character.FORMAT
                    && Character.getType(c) != Character.SURROGATE && c != 0x2028 && c != 0x2029)),
                "Use at most 800 UTF-16 units of plain text without links or control characters");
        return notes.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n");
    }

    private static PrivateKey releaseKey(Path path, X509Certificate cert) throws Exception {
        String password = System.getenv("CORECUT_STORE_PASS");
        require(password != null && !password.isEmpty(), "Missing local signing password");
        char[] pass = password.toCharArray();
        try (InputStream in = Files.newInputStream(path)) {
            KeyStore store = KeyStore.getInstance("PKCS12");
            store.load(in, pass);
            require(store.isKeyEntry("touch") && cert.equals(store.getCertificate("touch")),
                    "Local touch certificate does not match the APK signer");
            return (PrivateKey) store.getKey("touch", pass);
        } finally {
            Arrays.fill(pass, '\0');
        }
    }

    public static void main(String[] args) {
        try {
            run(args);
        } catch (IllegalArgumentException e) {
            System.err.println(e.getMessage());
            System.exit(1);
        } catch (Exception e) {
            System.err.println("APK or signature check failed (" + e.getClass().getSimpleName() + ")");
            System.exit(1);
        }
    }

    private static void run(String[] args) throws Exception {
        require(args.length == 7 && ("sign".equals(args[0]) || "verify".equals(args[0])), "Invalid operation");
        Path apk = Path.of(args[1]);
        String version = args[3], channel = args[5];
        int code = Integer.parseInt(args[4]);
        require(channel.equals("preview") || channel.equals("beta"), "Invalid release channel");
        byte[] input = System.in.readNBytes(3201);
        String notes = UTF_8.newDecoder().decode(java.nio.ByteBuffer.wrap(input)).toString();
        String text = escapedNotes(notes);
        X509Certificate cert = checkApk(apk, Path.of(args[2]), version, code);
        byte[] payload = ("{\"schema\":1,\"package\":\"" + PACKAGE + "\",\"version\":\"" + version
                + "\",\"code\":" + code + ",\"size\":" + Files.size(apk) + ",\"sha256\":\"" + sha256(apk)
                + "\",\"channel\":\"" + channel + "\",\"notes\":\"" + text + "\"}").getBytes(UTF_8);
        String algorithm = switch (cert.getPublicKey().getAlgorithm()) {
            case "RSA" -> "SHA256withRSA";
            case "EC" -> "SHA256withECDSA";
            default -> throw new IllegalArgumentException("Unsupported APK key type");
        };
        Signature check = Signature.getInstance(algorithm);
        byte[] signature;
        if ("sign".equals(args[0])) {
            check.initSign(releaseKey(Path.of(args[6]), cert));
            check.update(payload);
            signature = check.sign();
        } else {
            signature = Base64.getDecoder().decode(args[6]);
        }
        check.initVerify(cert);
        check.update(payload);
        require(check.verify(signature), "Signature mismatch for reconstructed APK metadata");
        var encoder = Base64.getEncoder();
        System.out.print("{\"payload\":\"" + encoder.encodeToString(payload)
                + "\",\"signature\":\"" + encoder.encodeToString(signature) + "\"}");
    }
}
