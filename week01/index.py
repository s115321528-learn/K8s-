from flask import Flask, request
import os

app = Flask(__name__)


@app.route('/')
def index():
    print("Received request from " + request.remote_addr)
    return "You've hit {}\n".format(os.uname()[1])


if __name__ == '__main__':
    app.run(host='0.0.0.0')
