package com.baptiste.backtester.data;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;

import org.springframework.stereotype.Service;

/**
 * MarketDataService
 */
@Service
public class MarketDataService {

    private static final DateTimeFormatter formatter = DateTimeFormatter.ofPattern("yyyy-MM-dd");
    private final double[] candlesFlat;

    // cree par Spring ==> stocke toutes les bougies sous forme de double[]
    MarketDataService() {
        try {
            var streamducsv = getClass().getResourceAsStream("/data/nasdaq_daily.csv");
            BufferedReader reader = new BufferedReader(new InputStreamReader(streamducsv, StandardCharsets.UTF_8));
            List<String> parsedCSV = reader.lines().toList();
            // les candlesFlat, qu'on convertit a la fin
            List<Double> valeurs = new ArrayList<>();

            for (String line : parsedCSV) {
                // create matcher for pattern p and given string
                String[] m = line.split(",");

                // si la ligne contient bien ce qu'on veut ET pas la ligne du debut
                if (m.length == 6 && !m[0].contains("Date")) {
                    String date = m[0];
                    String openPrice = m[1];
                    String highestPrice = m[2];
                    String lowestPrice = m[3];
                    String closePrice = m[4];
                    String volume = m[5];

                    // la date de la bougie
                    LocalDate dateOfLine = LocalDate.parse(date, formatter);

                    // si la date actuelle est superieure ou egale au beginTime
                    /*
                           struct Candle {
                           std::time_t time;
                           double openPrice;
                           double highest;
                           double lowest;
                           double closePrice;
                           double volume;
                           };
                           */
                    // add time
                    valeurs.add((double) dateOfLine.atStartOfDay(ZoneOffset.UTC).toEpochSecond());
                    // add open
                    valeurs.add(Double.parseDouble(openPrice));
                    // add highest
                    valeurs.add(Double.parseDouble(highestPrice));
                    // add lowest
                    valeurs.add(Double.parseDouble(lowestPrice));
                    // add close
                    valeurs.add(Double.parseDouble(closePrice));
                    // add volume
                    valeurs.add(Double.parseDouble(volume));
                } else if (m.length != 6 && !m[0].contains("Date")) {
                    throw new IllegalStateException("The CSV format is not right -- ligne = " + line);
                }
            }
            //convertit le Array<double> ==> double[]
            this.candlesFlat = valeurs.stream().mapToDouble(Double::doubleValue).toArray();

        } catch (Exception e) {
            throw new IllegalStateException("Error in backend -- MarketDataService ", e);
        }
    }

    public double[] getCandles(long begin, long end) {

        List<Double> res = new ArrayList<>();
        for (int i = 0; i < this.candlesFlat.length / 6; i++) {

            // si ds la bonne periode de temps
            if (this.candlesFlat[6 * i] >= begin && this.candlesFlat[(6 * i)] <= end) {
                res.add(candlesFlat[ (6 * i + 0)]);
                res.add(candlesFlat[ (6 * i + 1)]);
                res.add(candlesFlat[ (6 * i + 2)]);
                res.add(candlesFlat[ (6 * i + 3)]);
                res.add(candlesFlat[ (6 * i + 4)]);
                res.add(candlesFlat[ (6 * i + 5)]);
            }
        }

        return res.stream().mapToDouble(Double::doubleValue).toArray();
    }

}
