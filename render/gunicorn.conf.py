# Gunicorn settings for MGY's synchronous Flask endpoints.
# Gemini calls are bounded in gemini_functions.py; this gives two sequential
# Gemini interactions enough room to finish without the default 30s worker kill.
timeout = 90
graceful_timeout = 30
keepalive = 5
