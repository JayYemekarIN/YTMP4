const express = require('express');
const cors = require('cors');
const YTDlpWrap = require('yt-dlp-wrap').default;
const app = express();

app.use(cors());
app.use(express.static('public'));

// Initialize yt-dlp
const ytDlpWrap = new YTDlpWrap();

// download the latest binary automatically on startup
(async () => {
    try {
        console.log('Checking for yt-dlp binary...');
        await ytDlpWrap.ensureGlobalBinary();
        console.log('✅ yt-dlp is ready.');
    } catch (e) {
        console.log('Downloading latest yt-dlp binary...');
        // If this fails, you might need to download manually, but it usually works
        await YTDlpWrap.downloadFromGithub();
        console.log('✅ Downloaded latest yt-dlp.');
    }
})();

// API: Get Video Info
app.get('/info', async (req, res) => {
    try {
        const url = req.query.url;
        if (!url) return res.status(400).json({ error: 'Missing URL' });

        // yt-dlp -J returns JSON info
        let jsonOutput = await ytDlpWrap.execPromise([url, '-J']);
        let info = JSON.parse(jsonOutput);

        // Filter Formats (Logic adapted for yt-dlp structure)
        const formats = info.formats || [];
        
        // Map formats to your frontend structure
        const videos = formats
            .filter(f => f.vcodec !== 'none' && f.acodec !== 'none') // Audio + Video
            .map(f => ({
                itag: f.format_id, // yt-dlp uses format_id, not itag
                quality: f.resolution || f.height + 'p',
                container: f.ext,
                size: f.filesize ? (f.filesize / 1024 / 1024).toFixed(1) + ' MB' : 'N/A'
            }));

        const audios = formats
            .filter(f => f.vcodec === 'none' && f.acodec !== 'none') // Audio Only
            .map(f => ({
                itag: f.format_id,
                bitrate: Math.round(f.abr) + 'kbps',
                container: f.ext,
                size: f.filesize ? (f.filesize / 1024 / 1024).toFixed(1) + ' MB' : 'N/A'
            }));

        res.json({
            title: info.title,
            thumbnail: info.thumbnail,
            videos: videos.reverse(), // Highest quality first
            audios: audios.reverse()
        });

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to fetch info' });
    }
});

// API: Download
app.get('/download', (req, res) => {
    const { url, itag, title, ext } = req.query;
    
    // Clean Title
    const cleanTitle = (title || 'video').replace(/[^\w\s]/gi, '');
    res.header('Content-Disposition', `attachment; filename="${cleanTitle}.${ext}"`);

    // Stream the download
    // -f selects the specific format ID (itag)
    let stream = ytDlpWrap.execStream([url, '-f', itag]);

    stream.pipe(res);

    stream.on('error', (err) => {
        console.error('Stream error:', err);
    });

    res.on('close', () => {
        // Kill the process if user disconnects
        stream.destroy(); 
    });
});

app.listen(5050, () => console.log('Server running on http://localhost:5050'));