# GripLab

GripLab guides a writer through seven pen grips (four common grips and three suggested for hand osteoarthritis) and compares readings from four force-sensitive resistors in a glove. The dashboard includes a hand heatmap, four sensor traces, optional comfort ratings and CSV import/export.

**[Download the latest code as a ZIP](https://github.com/abeer-devs/GripLab/archive/refs/heads/main.zip)**. GitHub builds this file from the current `main` branch, so it always matches the code here. Unzip it and follow the steps below.

## Try it without an Arduino

1. Open a terminal in this folder with Node.js 20 or later installed.
2. Run `npm ci` once to install the USB serial driver, then run `npm start`.
3. Open [GripLab](http://127.0.0.1:4173). Demo mode starts automatically.
4. Choose **Start guided trials**. Use a 5-second duration for a quick walkthrough. Try dynamic tripod, lateral tripod, dynamic quadrupod and lateral quadrupod, then the osteoarthritis grips: built-up barrel, bent-thumb tripod and interdigital. Open **Compare grips** to see the recorded results.

The app runs locally. For demo mode and CSV import only, `node server.mjs` also works without installing the serial package. Recordings and glove locations are saved in the current browser. Use **Export CSV** to back up or share a recording.

## Set up the Uno R3

Open `firmware/GripLab/GripLab.ino` in Arduino IDE, choose **Arduino Uno** and the board's port, then upload the sketch. The sketch sends `time_ms,a1,a2,a3,a4` at 115200 baud and samples every 50 ms.

| Breadboard row | Uno input | Example glove placement |
| --- | --- | --- |
| 5 | A1 | Thumb |
| 10 | A2 | Index finger |
| 15 | A3 | Middle finger |
| 20 | A4 | Ring finger |

The sketch expects one voltage divider per FSR. With USB unplugged while wiring, connect one FSR lead to **5V** and the other to its analog signal row. Put a fixed resistor between that signal row and **GND**. A 10 kΩ resistor is a starting point for an FSR-402-style sensor. Connect the breadboard rails to the Uno's 5V and GND pins and confirm which holes share the same strip. A breadboard's center gap separates the strips on either side of a row. Pressing a pad should increase its own channel's reading. Confirm the supply pins, resistor values and actual glove placement on your build. [Interlink FSR 402 datasheet](https://media.digikey.com/PDF/Data%20Sheets/Interlink%20Electronics.PDF/FSR402.pdf) · [Arduino Uno analog inputs](https://docs.arduino.cc/tutorials/uno-rev3/AnalogInput/)

1. Close Arduino IDE's Serial Monitor and Serial Plotter so the dashboard can open the port.
2. Open the dashboard on the same computer as the Uno. Click **Connect Arduino** and choose the USB serial port shown in Arduino IDE under **Tools > Port**. On Windows the name is usually `COM` followed by a number. If the list is empty, check the USB data cable, reconnect the board and click **Refresh ports**.
   In Chrome or Edge, the browser shows its own port list and reads the Uno directly (Web Serial). This is the fastest path. Other browsers use the GripLab server and its port list. The Uno restarts when the port opens, so readings begin after about 2 seconds.
3. In **Sensor setup**, match all four pads to the actual glove locations. Press each pad individually and check that the intended channel responds.
4. Put on the glove, relax your hand and click **Zero sensors** while the pads are unloaded. Repeat after reconnecting or moving the pads.
5. Record all seven grips with the same duration, glove layout, pen and writing sample. Rest between trials and optionally rate comfort from 1 to 5.

If **USB stream paused** appears, GripLab has stopped receiving valid readings and is showing the last sample. Disconnect in GripLab, then view the Uno in Arduino IDE’s Serial Monitor at 115200 baud. Hold one pad gently for five seconds and watch its column. Stop the Serial Monitor before reconnecting in GripLab. If the stream stays live but the heatmap fades, check **Raw A1–A4** in **Sensor setup**. If the raw count rises but the adjusted reading stays near zero, release the pads and zero them again.

If several channels rise together, lay the glove flat and press one pad with the others unloaded. Check **Raw A1–A4**. If the channels still track one another, check the same test in Arduino IDE at 115200 baud. With USB unplugged, check that each analog jumper has its own junction with one FSR lead and one resistor lead, on the same connected five-hole strip. The 5V and GND rails can be shared. Keep the four analog junctions separate.

## Read the results

The heatmap shows the four measured locations. Comparison maps show the mean at each location, and the trace shows readings over the whole trial. The app subtracts the unloaded baseline, floors the result at zero, and adds the four channel averages to calculate **Mean load**. **Peak channel** is the highest individual channel reading in that recording.

The values are relative ADC counts. Converting an FSR reading to force requires calibration with known loads, and pressure also requires the contact area. Compare short trials recorded under the same conditions. Lower sensor load and self-reported comfort are two observations about the trial. Establishing long-session comfort would require repeat measurements over longer writing sessions. The four grip names follow the descriptions used in a published handwriting study. [Schwellnus et al., Writing Forces Associated With Four Pencil Grasp Patterns](https://pmc.ncbi.nlm.nih.gov/articles/PMC3722657/)

The three osteoarthritis grips come from hand-therapy guidance for thumb-base and finger arthritis: a large-barrel or padded pen ([Mayo Clinic](https://www.mayoclinic.org/diseases-conditions/arthritis/in-depth/joint-protection/art-20546794)), a tripod with the thumb tip joint kept bent and the wrist extended ([South Tees NHS hand therapy](https://www.southtees.nhs.uk/?p=21484)), and resting the pen between the index and middle fingers ([ASSH](https://www.assh.org/handcare/blog/advice-from-a-certified-hand-therapist-modifications-to-pencil-grip-for-handwriting)). They have no photos, so the trial page lists cues instead. A hand therapist can recommend the right grip for a specific person.

The guided-trial images show cropped views of Appendix A by Juan E. Jiménez, Eduardo Garcia and Jennifer Balade (2026), published under CC BY 4.0. [Source article](https://doi.org/10.1007/s11145-026-10876-4) · [CC BY 4.0 license](https://creativecommons.org/licenses/by/4.0/)

### Import or export data

**Import CSV** accepts the app's exports and raw sketch captures with the header `time_ms,a1,a2,a3,a4`. The first column label can also be `elapsed_ms`. Keep one reading per line and include one integer from 0 to 1023 for each of A1 through A4. Raw captures use the current glove locations and display raw ADC values. The app groups guided demo, guided Arduino and imported recordings in the comparison view.
