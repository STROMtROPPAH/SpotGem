package exceptions;

/**
 * Thrown when reading a line from data .txt files that has corrupted or missing tokens.
 */
public class InvalidDataFormatException extends Exception {
    private final String lineData;
    private final int lineNumber;

    public InvalidDataFormatException(String message, String lineData, int lineNumber) {
        super(message + " (At line " + lineNumber + ": '" + lineData + "')");
        this.lineData = lineData;
        this.lineNumber = lineNumber;
    }

    public String getLineData() {
        return lineData;
    }

    public int getLineNumber() {
        return lineNumber;
    }
}
