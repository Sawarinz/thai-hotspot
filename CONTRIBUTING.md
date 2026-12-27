# Contributing · ร่วมพัฒนา

Bug reports, ideas and code are welcome, in Thai or English.
ยินดีรับรายงานปัญหา ข้อเสนอแนะ และโค้ด ทั้งภาษาไทยและภาษาอังกฤษ

- **Found a problem or have an idea?** Open an [issue](https://github.com/Sawarinz/thai-hotspot/issues).
- **Want to change the code?** Fork the repository, make your change on a branch, and open a pull request.

## Run it on your computer
```bash
pip install shapely
python3 scripts/fetch_firms.py    # downloads the data, no key needed
python3 scripts/dev_server.py     # then open http://127.0.0.1:8010
```
On a Mac you can double-click `Start Hotspot App.command` instead. There is no build step: edit a file and reload the page.

## Before you open a pull request
- Try the page in Thai and English, and at phone width.
- Put every text shown to users in `js/i18n.js`, in both languages.
- Check that the browser console shows no errors.
- **Never commit a FIRMS key.** Use the `FIRMS_MAP_KEY` environment variable or GitHub Secret.

## Run your own copy of the website
Fork the repository, then on your fork open the **Actions** tab and enable workflows, set
**Settings → Pages → Source** to **GitHub Actions**, and run **Update hotspots and deploy** once.
Adding your own `FIRMS_MAP_KEY` secret is recommended.
